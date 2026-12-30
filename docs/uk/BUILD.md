# Запуск і збирання

[English](../en/BUILD.md) · **Українська**

Усі інші подробиці (ізоляція агентів, MCP, панелі, API сервера) у [довіднику](GUIDE.md).

## Що потрібно

- Node.js 22+
- Хоча б один агент із виконаним входом: Claude Code (`claude auth login`), Codex (`codex login`) або Antigravity CLI (`agy login`)

Команди однакові на macOS, Windows і Linux.

## Вебінтерфейс

```
npm start              # встановить залежності, збере і відкриє браузер
npm start -- --demo    # подивитися інтерфейс без витрати лімітів
```

Можна двічі клацнути `Consilium.cmd` на Windows або `Consilium.command` на macOS (там першого разу: правий клік → «Відкрити»). Зупинити: Ctrl+C у вікні термінала.

## Настільні пакети

```
npm run desktop:dist      # пакети для цієї системи, у release/
npm run desktop:dist:dev  # «Consilium Dev» у release-dev/, ставиться поруч із релізом
npm run desktop           # запуск без пакування, для розробки
```

- **Windows**: інсталятор. Програма NSIS не відкриває шляхів, довших за 260 символів: збирайте в теці з коротким шляхом, наприклад `C:\code\consilium`.
- **macOS**: `.dmg` і `.zip` для Apple Silicon. Щоб мати диктування, спершу виконайте `npm run build:voice` (Xcode 26 або новіший). [Підпис](signing.md) необов'язковий.
- **Linux**: `.deb` і `.tar.gz`.

Кожна система збирає власні пакети. Агентів усередині немає: додаток запускає тих, що у вас встановлені.

## Командний рядок

```
npm run dev -- doctor                                         # чи все готово
npm run dev -- doctor --live                                  # мінімальні реальні виклики
npm run dev -- ask "Чи переходити на GraphQL?"                # консиліум у терміналі
npm run dev -- ask "..." --panel debate --project ~/code/app  # дебати з контекстом проєкту
npm run dev -- panels                                         # панелі, ролі й сценарії
```

Усі опції `ask` є в [довіднику](GUIDE.md#командний-рядок).

## Розробка

```
npm run check   # типи + lint + тести
npm run build   # ядро + вебінтерфейс у dist/
```

Вебінтерфейс (Preact + Vite, `web/`) з гарячим перезавантаженням: `npm run dev -- serve --no-token` в одному терміналі і `npm run dev:web` в іншому.
