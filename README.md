# 💧 自來水公司3D大亂鬥：罪惡營業處 v2.0（Grand Theft Water Corp 3D）

受《俠盜獵車手（GTA）》手機版啟發的 **次世代 3D 沙盒動作惡搞網頁遊戲**。從 v1.0 全面升級為 **Vite + TypeScript + Three.js（黃金午後 PBR 渲染）+ Rapier3D WASM（四輪懸吊載具與角色物理）+ 全開源 CC0 GLB 骨骼模型管線**，純網頁零安裝即開即玩，鎖定手機瀏覽器穩定 60fps。

- **v2.0 線上試玩（GitHub Pages）**：https://happyfarmer-dot.github.io/grand-theft-water-corp-3d-v2/
- **v2.0 GitHub 倉庫**：https://github.com/happyfarmer-dot/grand-theft-water-corp-3d-v2
- **舊版 v1.0 保留標籤與原倉庫**：`git tag v1.0`（[grand-theft-water-corp-3d](https://github.com/happyfarmer-dot/grand-theft-water-corp-3d)）

---

## ✨ v2.0 Milestone 1 核心升級亮點

1. **次世代引擎與物理底座（Vite + TypeScript + Rapier3D WASM）**
   - `KinematicCharacterController`：支援平滑牆面滑行、自動跨步台階與 Coyote-Time 跳躍。
   - `DynamicRayCastVehicleController`：6 款 CC0 GLB 載具皆具備真實四輪彈簧懸吊、前輪轉向、車輪轉動、車身側傾、手煞甩尾白煙與瀝青胎痕、高速撞擊車損冒煙起火與爆炸。
2. **正宗 GTA 手機版雙手操控與 360° 鏡頭**
   - 步行模式：左半螢幕任意觸控生成浮動類比搖桿（推到底自動衝刺）＋右半螢幕 360° 自由拖曳視角＋過肩瞄準（OTS）＋ Spring-Arm 防穿牆攝影機。
   - 駕駛模式：上車自動切換 GTA 經典左手左右轉向大按鍵（設定內可一鍵切換搖桿轉向）＋右手油門／煞車倒車／手煞甩尾／喇叭警笛／下車，搭配行進自動鏡頭回正與車速動態 FOV。
3. **全開源 CC0 GLB 3D 資產與黃金午後氛圍**
   - 導入 CC0 骨骼動畫人物（32 組動作狀態機＋台水安全帽／反光背心／大號管鉗骨骼掛載）、6 款真實比例載具（台灣小黃計程車、藍白塗裝台水高壓水車、工務小貨車、鏟裝機、紅藍爆閃警車、局長跑車）與 260m 市區天際線。
   - 經典 GTA 風格 Loading Screen 插畫輪播＋手機三段自適應畫質（自動保底 60fps）＋旋轉式圓形 GTA 雷達。

---

## 🕹️ 操作指南

### 💻 桌機鍵鼠
- **點擊畫面**：鎖定滑鼠進行 360° 自由視角（按 `Esc` 解鎖並開啟設定）
- **`WASD` / 方向鍵**：移動 / 駕駛轉向與加減速
- **`Shift`**：衝刺
- **`Space`**：跳躍 / 載具手煞甩尾
- **`滑鼠左鍵`**：管鉗揮擊（可砸破營業處落地玻璃門）
- **`滑鼠右鍵`**：過肩瞄準視角（OTS）
- **`F` / `Enter`**：搶奪駕駛載具 / 下車
- **`H`**：按喇叭 / 警車開關紅藍爆閃警笛
- **`V` / `C`**：切換近距／標準／遠距攝影機視角

### 📱 手機觸控
- **步行**：左手觸碰左半螢幕任意處拖曳移動，右手滑動右半螢幕 360° 轉視角，右下角揮擊／跳躍／衝刺／瞄準／搶車。
- **駕駛**：上車自動切換左手方向鍵（或於設定頁切換為浮動搖桿）＋右手油門／煞車／手煞甩尾／喇叭／下車。

---

## 🛠️ 本地開發與建置

```bash
npm install
npm run dev       # 本地開發伺服器 (http://localhost:5173)
npm run build     # TypeScript 型別檢查 + Vite 生產打包 (輸出 dist/)
npm run preview   # 本地預覽生產包
```

---

## 📜 授權資訊

3D 模型素材皆採 **CC0-1.0（Kenney）**，詳細清單見 [public/assets/LICENSES.md](public/assets/LICENSES.md)。
