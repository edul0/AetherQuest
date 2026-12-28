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

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
