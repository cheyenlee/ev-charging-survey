/* 問卷設定。施測前由研究團隊檢查並填寫。 */
const CONFIG = {
  /* 接收作答資料的網址（Google Apps Script 部署後的「網頁應用程式」網址，結尾是 /exec）。留空時資料不會回傳，只能由參與者交回作答資料碼 */
  SUBMIT_URL: "https://script.google.com/macros/s/AKfycbysxp_1FxA98u-ScDPyJJmQzkHGzypKSaMZNH6LhsGKZR86783dueDqFgJMYTz-YhKo/exec",
  CONSENT_URL: "https://www.surveycake.com/s/nk3n8",             // SurveyCake 知情同意書的網址；直接開啟本站、還沒看過同意書的人會看到這個連結
  GENERAL_QUOTA_FULL: false,   // 不具相關背景的一般名額額滿後改成 true：A9 選「以上皆非」者會看到說明並結束，不保存資料
  MODE: "formal",              // formal 正式｜pilot 測試
  A5_ENDS_SURVEY: true,        // 近一年沒有開車經驗者結束作答（IRB 附件 A5）。上一版為 false
  ALLOW_NO_PID: false,         // 直接進入實驗1-2 時，是否允許沒有研究代碼（僅測試時開啟）
  STATIC_FALLBACK: false,      // 影片無法播放時是否允許改看靜態畫面作答。IRB 計畫書與論文都沒有這項程序，正式施測請維持 false
  AUTO_RETRY: 2,               // 影片載入失敗時自動重試次數
  LOAD_TIMEOUT_MS: 20000,      // 超過此時間仍無法播放，視為載入失敗
  BALANCE_POSITION: true,      // 實驗1-2：每組階梯內、固定題內，兩站的 A／B 位置各半；false 則逐題擲硬幣（上一版）
  REWARD: { amounts: { "1-1": 100, "1-2": 200, "1-3": 300 } },
  /* 作答品質檢查。太快或連續相同時提醒並請參與者重答；門檻是暫定值，須用前測的作答時間分布校正 */
  QUALITY: {
    ON: true, MAX_RETRY: 2,                            // 同一題最多請他重答幾次；之後收下答案並在資料中標記
    FAST_MS: { "1-1": 1500, "1-2": 600, "1-2c": 1500, "1-3": 3000, "1-3q": 1200 },   // 選項出現到按下一題的最短時間；1-2c 為需要評估把握的題目，1-3q 為理解題與注意力題
    PAGE_MS_PER_Q: 800,                                // 問項頁：平均每題的最短時間
    SAME_RUN: 5,                                       // 1-1、1-3 連續幾題相同就重答這幾題
    SAME_11_MEAN_MS: 4000,                             // 1-1 相同答案可能是真實偏好，所以另外要求平均作答時間低於這個值才算亂填
    SAME_12: 8, SAME_12_MEAN_MS: 1500,                 // 1-2 只看「一直點同一個位置而且很快」，不看偏好；階梯題不能倒退，所以只重答當題
  },
  /* 下一部分的網址；程式會自動加上 ?pid=研究代碼 */
  NEXT_URL: { "1-1": "../part2/index.html", "1-2": "../part3/index.html" },
};
const nextLink = (exp, label) => `${rewardHTML()}<p>可以先休息一下，準備好再繼續。</p><p><a class="btn" id="nextexp" href="${CONFIG.NEXT_URL[exp]}?pid=${S.pid}">前往${label}</a></p>`;
