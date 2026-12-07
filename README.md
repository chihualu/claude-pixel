# 雲隱仙府

雲隱仙府是 Claude Code 的即時活動看板。可在水墨山門查看成員、派系、Session 事務、近期事件及模型 Token 用量。頁面每 15 秒刷新，時間以台灣時區呈現。

山門預設有迎仙殿、天劍峰、丹霞峰和藏經峰。按「配置山峰」可新增、改名、移除山峰，並把成員分配到指定地點。未分配的成員留在主殿。角色仍依最近活動切換姿勢，位置取決於手動配置。

點選地圖標記或地點卡片可進入該處近景，查看成員、最近活動、Session 事務、工具與模型用量。地圖最多顯示八個地點，每個地點最多繪製三位角色。下方卡片列出所有地點與人數。畫面支援暫停動作和裝置的減少動態效果設定。

配置儲存在目前網址的瀏覽器中，示範資料與 Loki 各有自己的配置。已分配的成員可以在沒有近期活動時重新配置。有 Email 的成員以名稱和網域保留歸屬，只有識別碼的成員需固定 `DASHBOARD_PSEUDONYM_KEY` 才能跨伺服器重啟配對。

每個 Session 是一件事務。卷宗可展開最近五筆事件。派系依 Email 網域分組，成員名稱顯示 `@` 前的部分。兩個以上的已分派系在所選時段都有輸入或輸出 Token 用量時，山門會顯示論劍特效。

## 本機啟動

需要 Node.js 22 或更新版本。專案沒有第三方套件。

```sh
npm run check
npm start
```

在本機瀏覽器開啟 `http://localhost:3000`。在雲端環境中，可使用平台配置的應用程式預覽。監聽地址與連接埠可用 `HOST`、`PORT` 設定。

未設定 `LOKI_URL` 時，介面會標示「示範資料」，以 Claude Code 的事件名稱和欄位產生樣本。樣本中的名稱、派系及數字均為虛構。

在 Windows PowerShell 可從專案目錄啟動並連接 Loki。請輸入 Loki 主機的基礎網址。

```powershell
$env:HOST = '127.0.0.1'
$env:LOKI_URL = Read-Host '請輸入 Loki 基礎網址後按 Enter'
npm.cmd start
```

## 讀取 Loki

部署時先把看板放在公司既有的內部網路與使用者存取控制後方。伺服器使用唯讀權限查詢 Loki，前端經由同一服務取得篩選後的資料。應用程式目前依賴部署環境提供登入與授權。

| 變數 | 用途 |
|---|---|
| `LOKI_URL` | Loki 或查詢 gateway 的基礎 URL，可含路徑前綴。服務會附加 `/loki/api/v1/query_range` |
| `LOKI_SERVICE_NAME` | Loki 的 `service_name`，預設 `claude-code` |
| `LOKI_TENANT_ID` | 啟用多租戶時使用的唯讀租戶標識 |
| `LOKI_BEARER_TOKEN` | Bearer 憑證，由部署環境提供 |
| `LOKI_USERNAME`、`LOKI_PASSWORD` | gateway 使用 Basic Auth 時由部署環境提供 |
| `DASHBOARD_PSEUDONYM_KEY` | 伺服器端假名金鑰。正式環境可設定固定的高熵密鑰，讓 ID 跨重啟維持一致 |

看板以 `user.account_uuid`、`user.id` 或 Email 識別成員，僅有 `session.id` 時顯示為事務角色。API 回傳 Email 的名稱與網域供介面顯示，Session 識別碼以伺服器端金鑰產生代碼。卷宗顯示最近有活動的 100 件事務，摘要會統計所選範圍內全部已讀取的事務。

每次 Loki 查詢最多取回 5,000 筆。達上限時看板會自動切分時間範圍，合併結果後再統計。若分段查詢仍未取齊資料，頁面會標示統計不完整。近期事件清單最多保留 120 筆。模型統計來自 API 請求事件的輸入與輸出 Token，包含有用量的 Claude Fable 型號。
