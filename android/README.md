# AetherQuest para Android

App Android que abre o site do AetherQuest em tela cheia. Como ele carrega o
site, tudo o que é publicado na Vercel chega no app sem instalar de novo.

## Compilar

Precisa de JDK 17+ e do Android SDK (platform 35, build-tools 35).

```bash
cd android
echo "sdk.dir=/caminho/do/android-sdk" > local.properties
# chave de assinatura (guarde fora do repositório; sem ela não dá para atualizar o app)
export AQ_KEYSTORE=/caminho/aetherquest-release.jks
export AQ_KEYSTORE_PASSWORD=...
export AQ_KEY_ALIAS=aetherquest
export AQ_KEY_PASSWORD=...
./gradlew assembleRelease
# APK em app/build/outputs/apk/release/app-release.apk
```

Publique só o build de release (não depurável). O de debug serve apenas para testes.

O endereço do site fica em `app/build.gradle.kts` (`SITE_URL`).
Ao mudar algo do app (não do site), suba `versionCode` e `versionName`.

O APK publicado para download fica em `public/download/aetherquest.apk`
(servido em `/download/aetherquest.apk`).
