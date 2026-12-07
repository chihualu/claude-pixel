# 雲隱仙府

雲隱仙府是 Claude Code 的即時活動看板。首頁有水墨山門、近期事件、工作項目與模型 Token 用量。角色依最後一次遙測事件顯示近期活動。頁面每 15 秒刷新，時間以台灣時區呈現。

角色依過去 15 分鐘內最後一筆事件切換姿勢：互動為閱卷、模型回應為入定、工具執行為練劍、工具權限為結印，其餘顯示歇息。可在畫面中暫停動作，並沿用裝置的減少動態效果偏好。

## 本機啟動

需要 Node.js 22 或更新版本。專案沒有第三方套件。

```sh
npm run check
npm start
```

在本機瀏覽器開啟 `http://localhost:3000`。在雲端環境中，可使用平台配置的應用程式預覽。監聽地址與連接埠可用 `HOST`、`PORT` 設定。

未設定 `LOKI_URL` 時，介面會標示「示範資料」，以 Claude Code 的事件名稱和欄位產生樣本。樣本中的人名、工作項目和數字均為虛構。

在 Windows PowerShell 可從專案目錄啟動並連接 Loki。請輸入 Loki 主機的基礎網址。

```powershell
$env:HOST = '127.0.0.1'
$env:LOKI_URL = Read-Host 'Loki 基礎網址'
npm start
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

看板使用 `user.account_uuid` 或 `user.id` 產生假名。只有 `session.id` 的事件會顯示為工作階段角色。每次 Loki 查詢最多取回 5,000 筆。達上限時看板會自動切分時間範圍，合併結果後再統計。若分段查詢仍未取齊資料，頁面會標示統計不完整。近期事件清單最多保留 120 筆。模型統計來自這些 API 回應事件的輸入與輸出 Token 欄位。

### 精準歸屬工作項目

在有可信工單對照資料的環節，把正確的工單編號寫入每筆需要歸屬的 OTEL log attribute `work_item.id`，例如 `ENG-241`。Loki 原生 OTLP 接收後，該欄位通常為 `work_item_id`。此欄位是看板的自訂欄位，需要由部署端提供。看板只統計事件中明確提供且符合工單格式的編號，畫面會顯示可歸屬事件的比例。工作項目的狀態和標題需要從工單系統取得。

接上公司 Loki 時，先用一筆去識別化事件確認 `service_name`、事件類型、`work_item_id`、帳號與 Session 欄位，以及 Token 欄位的實際格式。
