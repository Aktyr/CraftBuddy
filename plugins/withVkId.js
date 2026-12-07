const {
  withAppBuildGradle,
  withProjectBuildGradle,
} = require("@expo/config-plugins");

const VK_MAVEN_REPOSITORY =
  "https://nexus-external.vkteam.ru/repository/maven/";

/**
 * Данные Android-приложения VK ID.
 *
 * Секрет требуется самим VK ID SDK и попадает в APK, но в git его хранить
 * нельзя: на сборке он приходит из переменных окружения EAS.
 */
function vkCredentials() {
  const clientId = (process.env.VKID_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.VKID_CLIENT_SECRET ?? "").trim();

  if (!clientId || !clientSecret) {
    throw new Error(
      "VK ID не настроен: задайте переменные окружения VKID_CLIENT_ID и " +
        "VKID_CLIENT_SECRET. Значения берутся из Android-приложения в " +
        "кабинете VK ID (id.vk.ru/business/go).",
    );
  }

  return { clientId, clientSecret };
}

function gradleString(value) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Добавляет maven-репозиторий VK ID в корневой build.gradle. */
const withVkRepository = (config) =>
  withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.contents.includes(VK_MAVEN_REPOSITORY)) return cfg;

    const marker = /(allprojects\s*\{\s*repositories\s*\{)/;
    if (!marker.test(cfg.modResults.contents)) {
      throw new Error(
        "Не найден блок allprojects.repositories в android/build.gradle: " +
          "не удалось подключить maven-репозиторий VK ID.",
      );
    }

    cfg.modResults.contents = cfg.modResults.contents.replace(
      marker,
      `$1\n    maven { url "${VK_MAVEN_REPOSITORY}" }`,
    );
    return cfg;
  });

/** Прописывает Manifest Placeholders, которые читает VK ID SDK. */
const withVkManifestPlaceholders = (config) =>
  withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.contents.includes("VKIDClientID")) return cfg;

    const { clientId, clientSecret } = vkCredentials();
    const redirectScheme = `vk${clientId}`;

    const placeholders = [
      "manifestPlaceholders = [",
      `      VKIDClientID: "${gradleString(clientId)}",`,
      `      VKIDClientSecret: "${gradleString(clientSecret)}",`,
      '      VKIDRedirectHost: "vk.ru",',
      `      VKIDRedirectScheme: "${gradleString(redirectScheme)}"`,
      "    ]",
    ].join("\n");

    const marker = /(defaultConfig\s*\{)/;
    if (!marker.test(cfg.modResults.contents)) {
      throw new Error(
        "Не найден блок defaultConfig в android/app/build.gradle: " +
          "не удалось прописать Manifest Placeholders VK ID.",
      );
    }

    cfg.modResults.contents = cfg.modResults.contents.replace(
      marker,
      `$1\n    ${placeholders}`,
    );
    return cfg;
  });

/**
 * Expo config plugin для нативного входа через VK ID.
 *
 * Репозиторий SDK нужен на этапе сборки, а Manifest Placeholders — для
 * activity самого VK ID SDK. Без них prebuild падает с непонятной ошибкой
 * слияния манифестов, поэтому здесь она заменена на явное сообщение.
 */
module.exports = function withVkId(config) {
  return withVkManifestPlaceholders(withVkRepository(config));
};
