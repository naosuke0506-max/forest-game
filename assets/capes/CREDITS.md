# 英雄のマントの出典

| ファイル | 英雄 | 出典 |
|---|---|---|
| `shield.glb` | 蒼溟聖騎の蒼いマント | 利用者が Tripo AI で作成（2026-12-01） |
| `sword.glb` | 紫電劍聖の黒い半マント | 同上 |
| `polearm.glb` | 巖嶽槍王の岩の外套 | 同上 |

- 元の模型（Tripo の書き出しそのまま。骨なし）は `source_models/capes/`
- `tools/characters/build_cape.py`（Blender）で、三角形を 4000 に減らし、体（`assets/characters/<名前>.glb`）の首と肩に合わせて大きさと位置を決め、
  体にめり込んだ所を押し出し、揺れる骨の鎖を入れた。質感の画像は 1024。揺らすのは `js/render/cape.js`
