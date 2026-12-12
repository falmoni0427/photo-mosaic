# モザイク職人

バレーボールの試合写真で、相手チームや審判、観客の顔をぼかすためのアプリです。スマホのブラウザで開いて使います。

https://falmoni0427.github.io/photo-mosaic/

写真はどこにも送りません。人を見つける処理もぼかしも、すべてスマホの中で行います。

## 使い方

写真を選んで、モザイクをかけない人（自分のチームの子）をタップします。あとは自動で周りの人にモザイクがかかるので、気になるところを直して保存します。自動を使わず、自分で囲んでぼかすこともできます。

## 手元で動かす

Node.js 24 で動かしています。

```
npm install
node tools/serve.mjs 8080 <空のフォルダ>
```

表示された URL をブラウザで開きます。テストは `npm test` で動きます。評価やスモークテストなど開発用の道具については [tools/README.md](tools/README.md) にまとめています。

## ライセンス

人と顔の検出に MediaPipe Tasks Vision とそのモデル（EfficientDet-Lite0、BlazeFace）を使っています。どちらも Apache License 2.0 で、`vendor/mediapipe/LICENSE` と `NOTICE` を同梱しています。モデルの取得元は `tools/vendor.mjs` に書いてあります。
