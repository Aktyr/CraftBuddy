const fs = require("node:fs");
const path = require("node:path");

/**
 * Готовит `dist` к публикации на GitHub Pages.
 *
 * Expo складывает шрифты иконок в `dist/assets/node_modules/...`. В ветке
 * `gh-pages` лежит `.gitignore` из шаблона React Native с правилом
 * `node_modules/`, поэтому `git add` молча пропускает эти шрифты и на сайте
 * иконки превращаются в пустые квадраты. Пустой `.gitignore` в корне сборки
 * перекрывает старое правило; флаг `--dotfiles` у gh-pages переносит его в
 * ветку.
 */
const dist = path.join(__dirname, "..", "dist");

if (!fs.existsSync(dist)) {
  throw new Error("dist не найден: сначала выполните npm run build");
}

fs.writeFileSync(path.join(dist, ".gitignore"), "", "utf8");
// Отключает Jekyll, чтобы GitHub Pages отдавал файлы как есть.
fs.writeFileSync(path.join(dist, ".nojekyll"), "", "utf8");
