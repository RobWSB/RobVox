# RobVox — Estratégia de Deploy Único, Atualizações e Google Play Store

Este guia descreve como publicar, atualizar e manter o **RobVox** simultaneamente na **Web (PWA)**, em **APK Android** e na **Google Play Store (TWA / Capacitor)** a partir de um único deploy na Vercel.

---

## 1. Como funciona a atualização automática em todos os canais

O RobVox utiliza uma arquitetura **Single-Deploy**: o código web publicado na Vercel (`https://robvox.vercel.app`) alimenta diretamente o PWA e o aplicativo empacotado via **TWA (Trusted Web Activity)** ou WebView online.

1. **Você faz `git push` / deploy na Vercel.**
2. O **Service Worker** (`public/sw.js`) detecta a nova versão em segundo plano sem derrubar a leitura atual nem apagar o IndexedDB (`books`, notas, progresso, vozes offline).
3. O componente `AppUpdateToast` exibe o aviso discreto:
   > **"Nova versão disponível — Atualizar agora"**
4. Ao tocar em **"Atualizar agora"**, o app envia `SKIP_WAITING` ao novo Service Worker e recarrega com a versão atualizada preservando 100% dos dados locais.

---

## 2. Quando é necessário enviar um novo AAB/APK para a Google Play Store?

Na maioria das evoluções de interface, leitor PDF, normalização de voz, correções de bugs e melhorias de TTS, **não é necessário** gerar novo AAB/APK — o deploy na Vercel atualiza todos os usuários automaticamente.

Envie uma nova compilação (`.aab`) na Play Console **apenas quando alterar**:

- Permissões nativas do Android (`AndroidManifest.xml`), como câmera, armazenamento ou notificações.
- Versão de `targetSdkVersion` / `compileSdkVersion` exigida anualmente pelo Google Play.
- Plugins nativos Capacitor/Android ou ponte nativa de áudio/billing.
- Ícone adaptativo do launcher, tela de splash nativa ou `package_name`.
- Chave de assinatura ou configuração de URL raiz do TWA.

---

## 3. Checklist de Variáveis de Ambiente (Vercel e Build Local)

Configure as variáveis abaixo em **Vercel → Project Settings → Environment Variables** (e em `.env.local` no desenvolvimento):

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `VITE_DISTRIBUTION_CHANNEL` | Recomendada | Define o canal ativo: `web` (padrão Vercel/PWA), `playstore` (oculta 100% de prompts de instalação/APK) ou `apk`. |
| `VITE_PLAY_STORE_URL` | Opcional | URL oficial do RobVox na Google Play Store (ex.: `https://play.google.com/store/apps/details?id=com.robvox.app`). Priorizada automaticamente em visitantes Android na Web. |
| `VITE_APK_DOWNLOAD_URL` | Opcional | Link HTTPS para download de APK fora da Play Store. **Nunca** é exibido quando `VITE_DISTRIBUTION_CHANNEL=playstore`. |
| `VITE_NEURAL_VOICE_MODEL_URL` (ou `NEURAL_VOICE_MODEL_URL`) | Opcional | URL HTTPS alternativa para o modelo neural Piper `.onnx` (padrão oficial já configurado para `pt_BR-faber-medium.onnx`). |
| `VITE_APP_VERSION` | Opcional | Versão exibida em *Sobre o RobVox* e *Ajustes* (ex.: `6.0` ou `6.1.0`). Padrão centralizado em `src/utils/appVersion.ts` / `src/config.js`. |
| `VITE_SUPABASE_URL` | Sim (licenças) | URL pública do projeto Supabase. |
| `VITE_SUPABASE_ANON_KEY` | Sim (licenças) | Chave pública `anon` do Supabase (com RLS ativo). |

> **Segurança:** Nunca use o prefixo `VITE_` em segredos de backend (`SUPABASE_SERVICE_ROLE_KEY`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`).

---

## 4. Digital Asset Links (Google Play Store TWA — Tela Cheia sem Barra do Navegador)

O arquivo `public/.well-known/assetlinks.json` já está publicado e protegido contra rewrites SPA em `vercel.json` (servido com `Content-Type: application/json`) e ignorado pelo Service Worker (`public/sw.js`).

### Onde editar ao gerar o app para a Google Play Store:

Abra o arquivo **`public/.well-known/assetlinks.json`**:

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.robvox.app",
      "sha256_cert_fingerprints": [
        "COLE_SUA_SHA256_AQUI"
      ]
    }
  }
]
```

1. **`package_name`** (linha 6): confirme se corresponde exatamente ao Application ID do seu app Android (ex.: `com.robvox.app`).
2. **`sha256_cert_fingerprints`** (linha 8): substitua `"COLE_SUA_SHA256_AQUI"` pela impressão digital **SHA-256** do certificado de assinatura do aplicativo em **Google Play Console → Configuração → Integridade do app → Assinatura de apps do Google Play** (você pode incluir mais de uma chave se quiser validar tanto o certificado de upload quanto o de produção).
3. Após o deploy na Vercel, valide acessando:
   `https://robvox.vercel.app/.well-known/assetlinks.json`
   Confirmando status **200 OK**, `Content-Type: application/json` e o JSON íntegro (sem redirecionar para `index.html`).

---

## 5. Voz Neural Offline sem Engordar o App

- Os modelos `.onnx` (Piper PT-BR) **não** são incluídos no bundle inicial nem no AAB/APK.
- O app abre imediatamente usando a **Voz do Dispositivo (Rápida)** e pode baixar o pacote neural sob demanda ou silenciosamente em segundo plano (preferindo Wi-Fi, com validação de integridade e cache LRU em IndexedDB/Cache API).
