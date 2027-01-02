plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
    id("com.google.gms.google-services")
    id("com.google.firebase.crashlytics")
}

android {
    buildFeatures { buildConfig = true }
    namespace = "id.codifiedtech.opscenter"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = "28.2.13676358"

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "id.codifiedtech.opscenter"
        manifestPlaceholders["crashReporting"] = "false"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = 33
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (System.getenv("OPS_KEYSTORE") != null) create("upload") {
            storeFile = file(System.getenv("OPS_KEYSTORE"))
            storePassword = System.getenv("OPS_STORE_PASSWORD")
            keyAlias = System.getenv("OPS_KEY_ALIAS")
            keyPassword = System.getenv("OPS_KEY_PASSWORD")
        }
    }
    buildTypes {
        release {
            manifestPlaceholders["crashReporting"] = "true"
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles("proguard-rules.pro")
            signingConfig = signingConfigs.findByName("upload")
        }
    }
}
dependencies {
    implementation("androidx.work:work-runtime:2.10.1")
    implementation("com.google.firebase:firebase-messaging:25.0.1")
    implementation("com.scottyab:rootbeer-lib:0.1.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.security:security-crypto:1.1.0")
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
