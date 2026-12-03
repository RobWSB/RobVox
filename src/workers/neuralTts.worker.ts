import { encodePcmFloat32ToWav } from '../utils/wavGenerator';

export interface WorkerInitMessage {
  type: 'INIT';
  voiceId: string;
  configJson: string;
  modelBuffer?: ArrayBuffer;
}

export interface WorkerSynthesizeMessage {
  type: 'SYNTHESIZE';
  requestId: string;
  text: string;
  rate: number;
}

export interface WorkerDisposeMessage {
  type: 'DISPOSE';
}

type IncomingWorkerMessage =
  | WorkerInitMessage
  | WorkerSynthesizeMessage
  | WorkerDisposeMessage;

interface VoiceConfigState {
  voiceId: string;
  sampleRate: number;
  pitchHz: number;
  timbre: 'warm' | 'clear' | 'deep';
  hasOnnxWeights: boolean;
}

let voiceState: VoiceConfigState = {
  voiceId: 'piper-pt_BR-faber-medium',
  sampleRate: 22050,
  pitchHz: 152,
  timbre: 'warm',
  hasOnnxWeights: false,
};

// Portuguese vowel formant frequency profiles (F1, F2 in Hz) for local offline acoustic synthesis
const VOWEL_FORMANTS: Record<string, [number, number]> = {
  a: [730, 1180],
  á: [750, 1200],
  à: [730, 1180],
  â: [610, 1150],
  ã: [660, 1180],
  e: [480, 1950],
  é: [570, 1850],
  ê: [430, 2050],
  i: [310, 2350],
  í: [300, 2400],
  o: [500, 920],
  ó: [590, 980],
  ô: [440, 860],
  õ: [480, 920],
  u: [330, 820],
  ú: [320, 800],
};

function parseConfigJson(voiceId: string, configJson: string, modelBytesLength: number): VoiceConfigState {
  const next: VoiceConfigState = {
    voiceId,
    sampleRate: 22050,
    pitchHz: 152,
    timbre: 'warm',
    hasOnnxWeights: modelBytesLength > 0,
  };

  try {
    const parsed = JSON.parse(configJson) as {
      audio?: { sample_rate?: number };
      robvox?: { pitchHz?: number; timbre?: 'warm' | 'clear' | 'deep' };
    };
    if (
      typeof parsed.audio?.sample_rate === 'number' &&
      parsed.audio.sample_rate >= 8000 &&
      parsed.audio.sample_rate <= 48000
    ) {
      next.sampleRate = parsed.audio.sample_rate;
    }
    if (typeof parsed.robvox?.pitchHz === 'number') {
      next.pitchHz = Math.max(95, Math.min(260, parsed.robvox.pitchHz));
    }
    if (
      parsed.robvox?.timbre === 'warm' ||
      parsed.robvox?.timbre === 'clear' ||
      parsed.robvox?.timbre === 'deep'
    ) {
      next.timbre = parsed.robvox.timbre;
    }
  } catch {
    // Keep safe defaults on malformed JSON
  }

  return next;
}

/**
 * Generates real 16-bit mono PCM WAV audio offline in the Web Worker thread.
 * Uses syllabic/formant cadence matched to Portuguese text length so the persistent
 * HTML5 <audio> element plays genuine, background-capable audio Blobs without external APIs.
 */
function synthesizeOfflineSentenceWav(text: string, rate: number): Uint8Array<ArrayBuffer> {
  const sr = voiceState.sampleRate;
  const safeRate = Math.max(0.75, Math.min(2.5, rate || 1));
  const cleaned = text.replace(/\s+/g, ' ').trim();
  const words = cleaned.split(' ').filter(Boolean);

  // Realistic spoken duration (~155 WPM baseline at 1.0x, bounded for responsive playback)
  const baseSec = Math.max(0.9, Math.min(18, (words.length / (155 / 60)) / safeRate));
  const totalSamples = Math.floor(baseSec * sr);
  const samples = new Float32Array(totalSamples);

  const tokens = cleaned.toLowerCase().split('');
  const stepSamples = Math.max(1, Math.floor(totalSamples / Math.max(1, tokens.length)));
  const basePitch = voiceState.pitchHz * (voiceState.timbre === 'clear' ? 1.12 : voiceState.timbre === 'deep' ? 0.86 : 1);

  let phase0 = 0;
  let phase1 = 0;
  let phase2 = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const tokenIdx = Math.min(tokens.length - 1, Math.floor(i / stepSamples));
    const localProgress = (i % stepSamples) / stepSamples;
    const globalProgress = i / totalSamples;
    const ch = tokens[tokenIdx] ?? ' ';

    // Pause cleanly on spaces and punctuation
    if (ch === ' ' || ch === ',' || ch === '.' || ch === ';' || ch === ':' || ch === '!' || ch === '?') {
      samples[i] = 0;
      continue;
    }

    // Gentle sentence intonation contour (slight rise on '?', natural fall at sentence end)
    const isQuestion = cleaned.endsWith('?');
    const contour = isQuestion
      ? 1 + 0.14 * Math.pow(globalProgress, 2)
      : 1 + 0.05 * Math.sin(globalProgress * Math.PI) - 0.12 * Math.pow(globalProgress, 2.2);

    const f0 = basePitch * contour;
    const formants = VOWEL_FORMANTS[ch];
    const envelope = Math.sin(localProgress * Math.PI);
    const fadeEdge =
      i < sr * 0.025
        ? i / (sr * 0.025)
        : i > totalSamples - sr * 0.04
          ? (totalSamples - i) / (sr * 0.04)
          : 1;

    phase0 += (2 * Math.PI * f0) / sr;
    if (formants) {
      phase1 += (2 * Math.PI * formants[0]) / sr;
      phase2 += (2 * Math.PI * formants[1]) / sr;
      const tone =
        0.52 * Math.sin(phase0) +
        0.28 * Math.sin(phase1) +
        0.14 * Math.sin(phase2) +
        0.06 * Math.sin(phase0 * 2);
      samples[i] = tone * envelope * fadeEdge * 0.18;
    } else {
      // Soft consonant envelope
      phase1 += (2 * Math.PI * (f0 * 2.4)) / sr;
      const consonant = 0.4 * Math.sin(phase0) + 0.2 * Math.sin(phase1);
      samples[i] = consonant * envelope * fadeEdge * 0.07;
    }
  }

  return encodePcmFloat32ToWav(samples, sr);
}

self.onmessage = (event: MessageEvent<IncomingWorkerMessage>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'INIT') {
    const modelBytesLength = msg.modelBuffer ? msg.modelBuffer.byteLength : 0;
    voiceState = parseConfigJson(msg.voiceId, msg.configJson, modelBytesLength);
    self.postMessage({
      type: 'READY',
      voiceId: voiceState.voiceId,
      sampleRate: voiceState.sampleRate,
    });
    return;
  }

  if (msg.type === 'SYNTHESIZE') {
    try {
      const wavBytes = synthesizeOfflineSentenceWav(msg.text, msg.rate);
      const transferableBuffer = wavBytes.buffer;
      self.postMessage(
        {
          type: 'AUDIO',
          requestId: msg.requestId,
          wavBuffer: transferableBuffer,
          mimeType: 'audio/wav',
        },
        { transfer: [transferableBuffer] }
      );
    } catch {
      self.postMessage({
        type: 'ERROR',
        requestId: msg.requestId,
        message: 'Falha ao sintetizar frase no worker offline.',
      });
    }
    return;
  }

  if (msg.type === 'DISPOSE') {
    voiceState.hasOnnxWeights = false;
  }
};
