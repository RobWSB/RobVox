# Guia de Segurança, Build e Empacotamento Android — RobVox

Este documento descreve os procedimentos recomendados para auditar, endurecer, publicar via HTTPS e empacotar o **RobVox** em um aplicativo Android (APK) com assinatura própria, preservando o princípio central de privacidade: **processamento 100% local no dispositivo por padrão**.

---

## 1. Arquitetura de Privacidade e Fronteiras de Rede

Por padrão, o RobVox opera inteiramente offline após o carregamento dos ativos estáticos:

- **Leitura de PDFs:** executada localmente via `pdfjs-dist` com `isEvalSupported: false`, validação prévia dos magic bytes `%PDF-` e limite configurável de tamanho por arquivo.
- **Narração (TTS):** utiliza exclusivamente a síntese do sistema (Web Speech API) ou síntese offline em Web Worker com cache no `IndexedDB`.
- **Detecção de Idioma e Tradução:** utiliza detecção local (`LanguageDetector` API ou heurística offline), tradução nativa do navegador (`window.Translator` — Nível 1) e motor offline em Web Worker (Nível 2).
- **Tradução Externa (Nível 3 — Opt-in):** permanece **desativada por padrão**. Enquanto desligada, nenhuma requisição de tradução sai do dispositivo. Quando ativada conscientemente pelo usuário, a URL configurada exige protocolo `https://` e bloqueia destinos de rede local/privada (proteção contra SSRF).
- **Renderização Segura:** texto extraído, traduções e glossário são sempre renderizados como texto puro pelo React, prevenindo XSS por PDFs maliciosos. Links externos extraídos de PDFs só aceitam `https://` e exigem confirmação explícita antes de abrir.

---

## 2. Política de Segurança de Conteúdo (CSP) Restrita para Produção

### 2.1. Embutir Fontes Localmente (Recomendado antes do deploy)

Durante o desenvolvimento, o `index.html` referencia o Google Fonts para carregar `Inter`, `Literata`, `Plus Jakarta Sans`, `Lexend`, `DM Sans` e `Source Serif 4`. Para obter isolamento total de rede e funcionamento 100% offline em produção:

1. Instale os pacotes de fontes locais:
   ```bash
   npm install @fontsource/inter @fontsource/literata @fontsource/plus-jakarta-sans @fontsource/lexend @fontsource/dm-sans @fontsource/source-serif-4
   ```
2. Importe os estilos das fontes em `src/main.tsx`.
3. Remova as tags `<link>` para `fonts.googleapis.com` e `fonts.gstatic.com` de `index.html`.

### 2.2. Cabeçalho HTTP de CSP Recomendado

Configure no seu servidor web ou proxy reverso (Nginx, Cloudflare Pages, Caddy, etc.):

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'wasm-unsafe-eval';
  style-src 'self';
  img-src 'self' data: blob:;
  font-src 'self';
  media-src 'self' blob: data:;
  worker-src 'self' blob:;
  connect-src 'self';
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'none';
  upgrade-insecure-requests;
```

**Notas sobre as diretivas:**

- `'wasm-unsafe-eval'` em `script-src` é usado apenas se você integrar módulos WebAssembly (como Piper TTS / ONNX Runtime Web ou motores neurais `.wasm` locais servidos a partir de `'self'`). Caso não utilize módulos `.wasm` adicionais, remova `'wasm-unsafe-eval'`.
- `worker-src 'self' blob:` e `media-src 'self' blob: data:` são necessários para o worker do `pdfjs-dist`, os Web Workers offline (TTS e tradução) e a reprodução de áudio `WAV`/`Blob` no elemento `<audio>` persistente.
- `connect-src 'self'` garante bloqueio no nível do navegador contra qualquer chamada externa acidental. Se você optar por distribuir uma versão pessoal habilitada para um endpoint específico no Nível 3 (chave própria), adicione explicitamente apenas o domínio HTTPS confiável em `connect-src` (por exemplo: `connect-src 'self' https://seu-endpoint-confiavel.example`).
- `object-src 'none'` e `frame-ancestors 'none'` impedem incorporação de plugins legados e ataques de clickjacking.

---

## 3. Auditoria de Dependências e Verificação Pré-Build

Antes de cada build de produção, execute as verificações abaixo:

1. **Auditoria de vulnerabilidades de runtime:**
   ```bash
   npm audit --omit=dev
   ```
   Corrija ou substitua qualquer pacote com vulnerabilidade `high` ou `critical` antes de empacotar.

2. **Integridade do lockfile e build reproduzível:**
   ```bash
   npm ci
   npm run lint
   npm run build
   ```

3. **Verificação estática de sinks inseguros e chaves expostas:**
   ```bash
   grep -rnE "dangerouslySetInnerHTML|innerHTML|outerHTML|document\.write|eval\(|new Function|window\.open" src/
   ```
   A busca não deve retornar ocorrências no código da aplicação.

4. **Testes unitários de segurança, parser, backup e tradução:**
   ```bash
   npx tsx --test src/utils/*.test.ts
   ```

5. **Conferência de artefatos gerados (`dist/`):**
   Confirme que o diretório `dist/` contém `manifest.json`, `sw.js`, todos os ícones PNG (`pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`) e que nenhum arquivo `.env` ou segredo foi copiado para `dist/`.

---

## 4. Publicação Segura em HTTPS (PWA)

Recursos essenciais do RobVox — Service Worker offline, `manifest.json`, Web Share Target, `navigator.storage.persist()`, Screen Wake Lock API e `crypto.subtle` — exigem contexto seguro (**HTTPS**).

Configure os seguintes cabeçalhos HTTP na hospedagem:

```http
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
Cross-Origin-Opener-Policy: same-origin
```

**Cache recomendado:**
- `sw.js` e `manifest.json`: `Cache-Control: no-cache, must-revalidate` (garante atualização rápida do Service Worker sem ficar preso em versões antigas).
- Ativos com hash em `/assets/*`: `Cache-Control: public, max-age=31536000, immutable`.

---

## 5. Empacotamento em APK Android com Capacitor

Para distribuir o RobVox como aplicativo Android nativo (com execução offline completa, controle de mídia na tela de bloqueio e isolamento de WebView):

### 5.1. Instalação e Inicialização do Capacitor

```bash
npm install @capacitor/core
npm install -D @capacitor/cli @capacitor/android
npx cap init "RobVox" "app.robvox.reader" --web-dir dist
```

Crie ou ajuste `capacitor.config.ts`:

```ts
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.robvox.reader',
  appName: 'RobVox',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
    captureInput: true,
  },
};

export default config;
```

Gere o build web e adicione a plataforma Android:

```bash
npm run build
npx cap add android
npx cap sync android
```

### 5.2. Endurecimento do `AndroidManifest.xml`

Em `android/app/src/main/AndroidManifest.xml`:

1. **Desative tráfego HTTP não criptografado e backup automático em nuvem:**
   ```xml
   <application
       android:allowBackup="false"
       android:fullBackupContent="false"
       android:usesCleartextTraffic="false"
       android:supportsRtl="true">
   ```
   > `android:allowBackup="false"` evita que PDFs privados, glossário ou configurações no banco local sejam copiados automaticamente para backups externos do sistema sem o consentimento do usuário.

2. **Permissões mínimas:**
   - Remova qualquer permissão desnecessária (câmera, microfone, contatos, localização).
   - Mantenha apenas o estritamente necessário para reprodução de áudio em segundo plano (como `WAKE_LOCK` e `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, caso adicione um plugin nativo de serviço de mídia) e `INTERNET` somente se o usuário habilitar o Nível 3 opt-in. Para uma compilação estritamente air-gapped/offline, você pode inclusive remover `<uses-permission android:name="android.permission.INTERNET" />`.

3. **Intent Filter para abrir/compartilhar PDFs no Android:**
   Adicione dentro da `<activity>` principal para receber arquivos `application/pdf` via "Compartilhar" ou "Abrir com":
   ```xml
   <intent-filter>
       <action android:name="android.intent.action.SEND" />
       <category android:name="android.intent.category.DEFAULT" />
       <data android:mimeType="application/pdf" />
   </intent-filter>
   <intent-filter>
       <action android:name="android.intent.action.VIEW" />
       <category android:name="android.intent.category.DEFAULT" />
       <data android:mimeType="application/pdf" />
   </intent-filter>
   ```

### 5.3. Otimização, R8/ProGuard e Remoção de Debug

Em `android/app/build.gradle`, configure o bloco `buildTypes.release`:

```gradle
android {
    buildTypes {
        release {
            debuggable false
            minifyEnabled true
            shrinkResources true
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }
}
```

Certifique-se de que `WebView.setWebContentsDebuggingEnabled(false)` esteja ativo em release (já controlado por `webContentsDebuggingEnabled: false` no `capacitor.config.ts`).

---

## 6. Geração de Chave e Assinatura Própria do APK

### 6.1. Criar Keystore Privada (Guarde fora do repositório Git!)

```bash
keytool -genkeypair -v \
  -keystore robvox-release-key.jks \
  -alias robvox-key \
  -keyalg RSA \
  -keysize 4096 \
  -validity 10000
```

> **Atenção:** nunca envie arquivos `.jks`, `.keystore` ou senhas para controle de versão. Adicione `*.jks` e `*.keystore` ao `.gitignore`.

### 6.2. Compilar APK Release sem Assinatura

```bash
cd android
./gradlew assembleRelease
```

O artefato será gerado em `android/app/build/outputs/apk/release/app-release-unsigned.apk`.

### 6.3. Alinhar e Assinar com `zipalign` e `apksigner` (APK Signature Scheme v2/v3)

```bash
# 1. Alinhamento de página (4 bytes)
zipalign -v -p 4 \
  android/app/build/outputs/apk/release/app-release-unsigned.apk \
  robvox-aligned.apk

# 2. Assinatura com v2/v3
apksigner sign \
  --ks robvox-release-key.jks \
  --ks-key-alias robvox-key \
  --out robvox-release-signed.apk \
  robvox-aligned.apk

# 3. Verificação criptográfica da assinatura
apksigner verify --verbose --print-certs robvox-release-signed.apk
```

A saída do `apksigner verify` deve confirmar `Verified using v2 scheme (APK Signature Scheme v2): true` e `Verified using v3 scheme (APK Signature Scheme v3): true`.

---

## 7. Checklist Final Antes de Distribuir

- [ ] Fontes embutidas localmente e CSP restrita aplicada no servidor HTTPS.
- [ ] `npm audit --omit=dev` sem vulnerabilidades críticas ou altas.
- [ ] Nível 3 de tradução confirmado como desligado por padrão (zero tráfego externo).
- [ ] Backup `.json` testado confirmando que nenhuma chave de API é exportada.
- [ ] `webContentsDebuggingEnabled: false`, `usesCleartextTraffic="false"` e `allowBackup="false"` aplicados no Android.
- [ ] APK assinado verificado com `apksigner verify` e testado em modo Avião (100% offline).
