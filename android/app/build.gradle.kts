plugins {
    id("com.android.application")
}

android {
    namespace = "app.aetherquest"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.aetherquest"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        // endereco do site que o app abre
        buildConfigField("String", "SITE_URL", "\"https://aetherquestrpg.vercel.app\"")
    }

    buildFeatures {
        buildConfig = true
    }

    // chave de assinatura so por variaveis de ambiente (nunca no repositorio):
    // AQ_KEYSTORE, AQ_KEYSTORE_PASSWORD, AQ_KEY_ALIAS, AQ_KEY_PASSWORD
    val keystorePath = System.getenv("AQ_KEYSTORE")
    signingConfigs {
        if (keystorePath != null) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("AQ_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("AQ_KEY_ALIAS")
                keyPassword = System.getenv("AQ_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isDebuggable = false
            if (keystorePath != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
