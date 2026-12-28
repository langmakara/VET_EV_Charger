// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  css: ["~/assets/css/main.css"],
  modules: ["@nuxtjs/ionic", "@nuxtjs/i18n"],
  i18n: {
    lazy: true,
    langDir: "../app/helpers/languages/sources",
    defaultLocale: "en",
    strategy: "no_prefix",
    locales: [
      { code: "en", iso: "en-US", name: "English", file: "en-US.ts" },
      { code: "km", iso: "km-KH", name: "Khmer", file: "km-KH.ts" },
      { code: "zh", iso: "zh-CN", name: "Chinese", file: "zh-CN.ts" },
    ],
    bundle: {
      optimizeTranslationDirective: false,
    },
  },
  ionic: {
    config: {
      swipeBackEnabled: true,
    },
  },
  ssr: false,
  router: {
    options: {
      hashMode: process.env.NUXT_HASH_MODE === "true",
    },
  },
  typescript: {
    tsConfig: {
      compilerOptions: {
        types: ["google.maps"],
      },
    },
  },
  vue: {
    compilerOptions: {
      isCustomElement: (tag) => tag === "capacitor-google-map",
    },
  },
  devServer: {
    port: 3001,
    host: "0.0.0.0",
  },
  nitro: {
    prerender: {
      routes: [],
      crawlLinks: false,
      failOnError: false,
    },
    output: {
      publicDir: "dist",
    },
  },
  experimental: {
    componentIslands: false,
  },
  routeRules: {
    "/**": {
      cors: true,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Origin, X-Requested-With, x-lang-id, lang-id",
      },
    },
    "/api/**": {
      cors: true,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Origin, X-Requested-With, x-lang-id, lang-id",
      },
    },
  },
  vite: {
    optimizeDeps: {
      include: ["ionicons/icons", "@capacitor/geolocation"],
    },
    server: {
      strictPort: false,
      allowedHosts: true,
    },
  },
  app: {
    baseURL: process.env.NUXT_APP_BASE_URL || "/vet-ev-charger/",
    head: {
      title: "EV Charger",
      link: [
        {
          rel: "icon",
          type: "image/svg+xml",
          href: process.env.NUXT_APP_BASE_URL === "./" ? "./images/logo.svg" : "/images/logo.svg",
        },
      ],
      script: [
        {
          innerHTML:
            'window.setMobileToken=function(t){window.pendingMobileToken=t;try{localStorage.setItem("access_token",t);document.cookie="access_token="+encodeURIComponent(t)+";path=/;max-age=604800";}catch(e){}};(function(){function getTitle(){var l=null;try{if(window.location&&window.location.search){var p=new URLSearchParams(window.location.search);l=p.get("langId")||p.get("lang_id")||p.get("lang");}}catch(e){}if(!l){try{var m=document.cookie.match(/(?:^|;\\s*)lang_id=([^;]*)/);if(m)l=decodeURIComponent(m[1]);}catch(e){}}if(l==="1"||l==="km"||l==="km-KH")return"ស្ថានីយ៍សាក EV";if(l==="3"||l==="zh"||l==="zh-CN")return"充电站";return"EV Charger";}function sendTitle(){var e=getTitle();if(window.flutter_inappwebview&&window.flutter_inappwebview.callHandler){window.flutter_inappwebview.callHandler("SetAppBarTitle",e).catch(function(){});}else if(window.SetAppBarTitle&&window.SetAppBarTitle.postMessage){window.SetAppBarTitle.postMessage(e);}}sendTitle();window.addEventListener("flutterInAppWebViewPlatformReady",sendTitle);document.addEventListener("DOMContentLoaded",sendTitle);})();',
        },
      ],
    },
  },
  build: {
    transpile: ["@tanstack/vue-query"],
  },
  runtimeConfig: {
    // Private: ONLY available inside the server/ directory
    apiBaseUrl: "",
    public: {
      apiBase: (() => {
        if (process.env.NUXT_PUBLIC_API_BASE) {
          return process.env.NUXT_PUBLIC_API_BASE;
        }
        const nodeEnv = (process.env.VITE_NODE_ENV || "dev").toLowerCase().trim();
        switch (nodeEnv) {
          case "pro":
          case "prod":
          case "production":
            return (
              process.env.VITE_API_URL_PROD 
            );
          case "qa":
            return (
              process.env.VITE_API_URL_QA
            );
          case "local":
            return (
              process.env.VITE_API_URL_LOCAL
            );
          case "dev":
          case "development":
          default:
            return (
              process.env.VITE_API_URL_DEV
            );
        }
      })(),
      nodeEnv: process.env.VITE_NODE_ENV || "dev",
      appName: process.env.VITE_APP_NAME || "VET EV Charger",
      googleMapApiKey: process.env.VITE_GOOGLE_MAP_API_KEY || "",
      webSocketUrl: process.env.WEB_SOCKET_URL,
    },
  },
  future: {
    compatibilityVersion: 4,
  },
});
