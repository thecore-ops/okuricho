const RECEIVED_KEY = "okuricho-gifts-v1";
const SENT_KEY = "okuricho-sent-v2";
const SETTINGS_KEY = "okuricho-settings-v1";

const addDays = (dateString, days) => {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

const toRelativeDate = daysFromToday => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
};

const sampleReceived = [
  {
    id: crypto.randomUUID(),
    person: "田中 一郎さん",
    date: toRelativeDate(-18),
    occasion: "結婚祝い",
    relationship: "友人",
    item: "ご祝儀",
    amount: 30000,
    returnNeeded: "true",
    dueDate: toRelativeDate(12),
    preference: "カタログギフト",
    address: "東京都世田谷区",
    memo: "大学時代からの友人。ご家族で楽しめるものがよさそう。",
    returned: false
  },
  {
    id: crypto.randomUUID(),
    person: "鈴木家",
    date: toRelativeDate(-42),
    occasion: "出産祝い",
    relationship: "親族",
    item: "ベビー食器セット",
    amount: 10000,
    returnNeeded: "true",
    dueDate: toRelativeDate(5),
    preference: "お菓子",
    address: "",
    memo: "",
    returned: false
  },
  {
    id: crypto.randomUUID(),
    person: "山本商店",
    date: toRelativeDate(-120),
    occasion: "お中元",
    relationship: "取引先",
    item: "ジュース詰め合わせ",
    amount: 5000,
    returnNeeded: "true",
    dueDate: toRelativeDate(35),
    preference: "グルメ",
    address: "",
    memo: "毎年やりとりあり",
    returned: false
  },
  {
    id: crypto.randomUUID(),
    person: "佐藤 美咲さん",
    date: toRelativeDate(-70),
    occasion: "誕生日",
    relationship: "友人",
    item: "花束",
    amount: 6000,
    returnNeeded: "false",
    dueDate: "",
    preference: "おまかせ",
    address: "",
    memo: "",
    returned: true
  }
];

const sampleSent = [
  {
    id: crypto.randomUUID(),
    person: "佐藤 美咲さん",
    date: toRelativeDate(-68),
    occasion: "誕生日",
    relationship: "友人",
    item: "ハンドクリーム",
    amount: 3500,
    sentKind: "original",
    linkedGiftId: "",
    deliveryMethod: "手渡し",
    address: "",
    memo: "自分から贈った誕生日プレゼント"
  },
  {
    id: crypto.randomUUID(),
    person: "小林ご夫妻",
    date: toRelativeDate(-25),
    occasion: "結婚祝い",
    relationship: "友人",
    item: "ペアグラス",
    amount: 8000,
    sentKind: "original",
    linkedGiftId: "",
    deliveryMethod: "配送",
    address: "",
    memo: ""
  }
];

let hasSavedLocalRecords = localStorage.getItem(RECEIVED_KEY) !== null || localStorage.getItem(SENT_KEY) !== null;
let received = loadReceived();
let sent = loadArray(SENT_KEY, sampleSent);
let settings = loadSettings();
const cloud = {
  client: null,
  user: null,
  ready: false,
  applying: false,
  saveTimer: null
};

function loadArray(key, fallback) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return Array.isArray(saved) ? saved : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function loadReceived() {
  const loaded = loadArray(RECEIVED_KEY, sampleReceived);
  return loaded.map(record => ({
    ...record,
    person: record.person || record.giver || "名前未記録"
  }));
}

function loadSettings() {
  try {
    return { reminderDays: 14, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) };
  } catch {
    return { reminderDays: 14 };
  }
}

function persist({ sync = true } = {}) {
  localStorage.setItem(RECEIVED_KEY, JSON.stringify(received));
  localStorage.setItem(SENT_KEY, JSON.stringify(sent));
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  hasSavedLocalRecords = true;
  if (sync) scheduleCloudSave();
}

function formatDate(value, options = {}) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ja-JP", { month: "short", day: "numeric", ...options })
    .format(new Date(`${value}T12:00:00`));
}

function formatMoney(value) {
  if (!Number(value)) return "金額未記録";
  return `¥${Number(value).toLocaleString("ja-JP")}`;
}

function daysUntil(dateString) {
  if (!dateString) return Infinity;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(`${dateString}T00:00:00`) - today) / 86400000);
}

function initial(name) {
  return name.replace(/\s|さん|家|商店|ご夫妻/g, "").slice(0, 1) || "贈";
}

function escapeHtml(value = "") {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function getSuggestedDue(occasion, dateString) {
  const dayMap = { "結婚祝い": 30, "出産祝い": 30, "香典": 49, "誕生日": 21, "手土産": 21, "その他": 30 };
  if (dayMap[occasion]) return addDays(dateString, dayMap[occasion]);
  const date = new Date(`${dateString}T12:00:00`);
  if (occasion === "お中元") date.setFullYear(date.getFullYear() + 1, 6, 1);
  if (occasion === "お歳暮") date.setFullYear(date.getFullYear() + 1, 11, 1);
  if (occasion === "お盆") date.setFullYear(date.getFullYear() + 1, 7, 1);
  return date.toISOString().slice(0, 10);
}

function budgetRange(amount) {
  if (!amount) return "金額を記録すると算出できます";
  const low = Math.round((amount / 3) / 500) * 500;
  const high = Math.round((amount / 2) / 500) * 500;
  return `${formatMoney(low)} 〜 ${formatMoney(high)}`;
}

function pendingReceived() {
  return received
    .filter(record => record.returnNeeded !== "false" && !record.returned)
    .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
}

function statusLabel(record) {
  if (record.returned) return "お返し済み";
  if (record.returnNeeded === "false") return "お返し不要";
  const days = daysUntil(record.dueDate);
  if (days < 0) return `${Math.abs(days)}日超過`;
  if (days === 0) return "今日まで";
  if (days <= settings.reminderDays) return `あと${days}日`;
  return "準備中";
}

function sentKindLabel(kind) {
  return { return: "お返し", original: "自分から", seasonal: "季節の贈りもの" }[kind] || "自分から";
}

function allRecords() {
  return [
    ...received.map(record => ({ ...record, direction: "received" })),
    ...sent.map(record => ({ ...record, direction: "sent" }))
  ].sort((a, b) => b.date.localeCompare(a.date));
}

function toCloudRecord(record, direction) {
  return {
    id: record.id,
    user_id: cloud.user.id,
    direction,
    person: record.person,
    record_date: record.date,
    occasion: record.occasion,
    relationship: record.relationship || null,
    item: record.item,
    amount: Number(record.amount || 0),
    return_needed: direction === "received" ? record.returnNeeded : null,
    due_date: direction === "received" && record.dueDate ? record.dueDate : null,
    preference: direction === "received" ? record.preference : null,
    returned: direction === "received" ? Boolean(record.returned) : false,
    sent_kind: direction === "sent" ? record.sentKind : null,
    linked_record_id: direction === "sent" && record.linkedGiftId ? record.linkedGiftId : null,
    delivery_method: direction === "sent" ? record.deliveryMethod : null,
    address: record.address || null,
    memo: record.memo || null,
    updated_at: new Date().toISOString()
  };
}

function fromCloudRecord(record) {
  const common = {
    id: record.id,
    person: record.person,
    date: record.record_date,
    occasion: record.occasion,
    relationship: record.relationship || "その他",
    item: record.item,
    amount: Number(record.amount || 0),
    address: record.address || "",
    memo: record.memo || ""
  };
  if (record.direction === "received") {
    return {
      ...common,
      returnNeeded: record.return_needed || "false",
      dueDate: record.due_date || "",
      preference: record.preference || "おまかせ",
      returned: Boolean(record.returned)
    };
  }
  return {
    ...common,
    sentKind: record.sent_kind || "original",
    linkedGiftId: record.linked_record_id || "",
    deliveryMethod: record.delivery_method || "その他"
  };
}

function setCloudStatus(message, connected = false) {
  const state = document.getElementById("cloudState");
  const description = document.getElementById("cloudDescription");
  const loginButton = document.getElementById("cloudSetupButton");
  const logoutButton = document.getElementById("cloudLogoutButton");
  const sidebarTitle = document.getElementById("sidebarSaveTitle");
  const sidebarText = document.getElementById("sidebarSaveText");
  if (state) state.textContent = message;
  if (description) {
    description.textContent = connected
      ? `${cloud.user.email} で同期しています。`
      : "メールでログインすると、どの端末からでも同じ記録を使えます。";
  }
  if (loginButton) {
    loginButton.hidden = connected;
    loginButton.textContent = "ログインして同期";
  }
  if (logoutButton) logoutButton.hidden = !connected;
  if (sidebarTitle) sidebarTitle.textContent = connected ? "クラウド同期中" : "この端末に保存中";
  if (sidebarText) sidebarText.textContent = connected ? "スマホ・PCで共有できます" : "ログインすると端末間で同期";
}

function scheduleCloudSave() {
  if (!cloud.ready || !cloud.user || cloud.applying) return;
  clearTimeout(cloud.saveTimer);
  setCloudStatus("同期中…", true);
  cloud.saveTimer = setTimeout(() => saveAllToCloud(), 500);
}

async function saveAllToCloud() {
  if (!cloud.client || !cloud.user) return;
  const receivedRows = received.map(record => toCloudRecord(record, "received"));
  const sentRows = sent.map(record => toCloudRecord(record, "sent"));

  try {
    if (receivedRows.length) {
      const { error } = await cloud.client.from("gift_records").upsert(receivedRows);
      if (error) throw error;
    }
    if (sentRows.length) {
      const { error } = await cloud.client.from("gift_records").upsert(sentRows);
      if (error) throw error;
    }

    const { data: remoteRows, error: readError } = await cloud.client
      .from("gift_records")
      .select("id,direction");
    if (readError) throw readError;

    const localIds = new Set([...received, ...sent].map(record => record.id));
    const staleSent = remoteRows.filter(row => row.direction === "sent" && !localIds.has(row.id)).map(row => row.id);
    const staleReceived = remoteRows.filter(row => row.direction === "received" && !localIds.has(row.id)).map(row => row.id);
    if (staleSent.length) {
      const { error } = await cloud.client.from("gift_records").delete().in("id", staleSent);
      if (error) throw error;
    }
    if (staleReceived.length) {
      const { error } = await cloud.client.from("gift_records").delete().in("id", staleReceived);
      if (error) throw error;
    }
    setCloudStatus("同期済み", true);
  } catch (error) {
    console.error("Cloud sync failed", error);
    setCloudStatus("同期できませんでした", true);
    showToast("クラウド同期に失敗しました。通信状態を確認してください");
  }
}

async function applyCloudSession(session) {
  cloud.user = session?.user || null;
  cloud.ready = false;

  if (!cloud.user) {
    setCloudStatus("現在：この端末に保存", false);
    return;
  }

  setCloudStatus("クラウドを確認中…", true);
  const { data, error } = await cloud.client
    .from("gift_records")
    .select("*")
    .order("record_date", { ascending: false });

  if (error) {
    console.error("Cloud load failed", error);
    setCloudStatus("同期できませんでした", true);
    return;
  }

  if (data.length) {
    cloud.applying = true;
    received = data.filter(record => record.direction === "received").map(fromCloudRecord);
    sent = data.filter(record => record.direction === "sent").map(fromCloudRecord);
    persist({ sync: false });
    renderAll();
    cloud.applying = false;
  }

  cloud.ready = true;
  if (!data.length && hasSavedLocalRecords) {
    await saveAllToCloud();
  } else if (!data.length) {
    cloud.applying = true;
    received = [];
    sent = [];
    persist({ sync: false });
    renderAll();
    cloud.applying = false;
    setCloudStatus("同期済み", true);
  } else {
    setCloudStatus("同期済み", true);
  }
}

async function initializeCloud() {
  const config = window.OKURICHO_CLOUD;
  if (!config || !window.supabase?.createClient) {
    setCloudStatus("クラウドを利用できません", false);
    return;
  }

  const authReturnUrl = location.href;
  cloud.client = window.supabase.createClient(config.url, config.publishableKey, {
    auth: {
      flowType: "implicit",
      detectSessionInUrl: true,
      persistSession: true
    }
  });
  const { data: { session } } = await cloud.client.auth.getSession();
  await applyCloudSession(session);
  if (session && /access_token=|code=/.test(authReturnUrl)) {
    switchView("settings");
    showToast("ログイン完了。クラウド同期を開始しました");
  }
  if (/error_description=/.test(authReturnUrl)) {
    switchView("settings");
    showToast("ログインリンクの期限が切れています。もう一度メールを送ってください");
  }
  cloud.client.auth.onAuthStateChange((event, nextSession) => {
    const wasLoggedIn = Boolean(cloud.user);
    setTimeout(async () => {
      await applyCloudSession(nextSession);
      if (event === "SIGNED_IN" && !wasLoggedIn) {
        switchView("settings");
        showToast("ログイン完了。クラウド同期を開始しました");
      }
    }, 0);
  });
}

function renderAll() {
  const pending = pendingReceived();
  document.getElementById("giftCount").textContent = received.length;
  document.getElementById("sentCount").textContent = sent.length;
  document.getElementById("returnCount").textContent = pending.length;
  document.getElementById("totalGiftStat").innerHTML = `${received.length}<small>件</small>`;
  document.getElementById("sentStat").innerHTML = `${sent.length}<small>件</small>`;
  document.getElementById("returnSentStat").textContent = `お返し ${sent.filter(record => record.sentKind === "return").length}件`;

  const now = new Date();
  const monthCount = received.filter(record => {
    const date = new Date(`${record.date}T12:00:00`);
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }).length;
  document.getElementById("monthGiftStat").textContent = `今月 ${monthCount}件`;
  document.getElementById("pendingStat").innerHTML = `${pending.length}<small>件</small>`;

  const urgent = pending.filter(record => daysUntil(record.dueDate) <= settings.reminderDays).length;
  document.getElementById("urgentStat").textContent = `期限間近 ${urgent}件`;
  document.getElementById("notificationDot").classList.toggle("show", urgent > 0);

  const people = new Set(allRecords().map(record => record.person)).size;
  document.getElementById("peopleStat").innerHTML = `${people}<small>人</small>`;
  document.getElementById("returnedStat").textContent = `お返し済み ${received.filter(record => record.returned).length}件`;

  renderUpcoming(pending);
  renderSeasons();
  renderRecent();
  renderReceivedTable();
  renderSentTable();
  renderTimeline();
  renderReturns(pending);
  renderPeople();
  refreshLinkedOptions();
}

function renderUpcoming(pending) {
  const root = document.getElementById("upcomingList");
  if (!pending.length) {
    root.innerHTML = emptyState("✓", "お返し待ちはありません", "ひとまず安心。新しい贈りものを記録しましょう。");
    return;
  }
  root.innerHTML = pending.slice(0, 3).map((record, index) => {
    const date = record.dueDate ? new Date(`${record.dueDate}T12:00:00`) : null;
    const days = daysUntil(record.dueDate);
    return `
      <article class="upcoming-item">
        <div class="date-tile ${index > 0 ? "sage" : ""}">
          <small>${date ? `${date.getMonth() + 1}月` : "未定"}</small>
          <strong>${date ? date.getDate() : "—"}</strong>
        </div>
        <div>
          <h3>${escapeHtml(record.person)}へのお返し</h3>
          <p>${escapeHtml(record.occasion)}・${escapeHtml(record.item)}（${formatMoney(record.amount)}）</p>
        </div>
        <span class="status-pill ${days > 14 ? "soon" : ""}">${statusLabel(record)}</span>
      </article>`;
  }).join("");
}

function renderSeasons() {
  const month = new Date().getMonth() + 1;
  const seasons = [
    { icon: "涼", name: "お中元", range: "7月上旬〜15日頃", target: 7 },
    { icon: "灯", name: "お盆", range: "8月13日〜16日頃", target: 8 },
    { icon: "結", name: "お歳暮", range: "12月上旬〜20日頃", target: 12 }
  ].sort((a, b) => ((a.target - month + 12) % 12) - ((b.target - month + 12) % 12));

  document.getElementById("seasonList").innerHTML = seasons.map(item => {
    const diff = (item.target - month + 12) % 12;
    return `<div class="season-item">
      <span class="season-dot">${item.icon}</span>
      <div><h3>${item.name}</h3><p>${item.range}</p></div>
      <strong>${diff === 0 ? "今月" : `${diff}か月後`}</strong>
    </div>`;
  }).join("");
}

function renderRecent() {
  const records = allRecords().slice(0, 5);
  const root = document.getElementById("recentList");
  if (!records.length) {
    root.innerHTML = emptyState("◇", "まだ記録がありません", "最初のやりとりを記録してみましょう。");
    return;
  }
  root.innerHTML = records.map(record => `
    <div class="recent-row">
      <div class="person-cell">
        <span class="avatar">${escapeHtml(initial(record.person))}</span>
        <div><strong>${escapeHtml(record.person)}</strong><small>${formatDate(record.date)}・${escapeHtml(record.relationship)}</small></div>
      </div>
      <span class="direction-badge ${record.direction}">${record.direction === "received" ? "↓ いただいた" : "↑ 贈った"}</span>
      <span>${escapeHtml(record.item)}</span>
      <span class="amount">${formatMoney(record.amount)}</span>
    </div>`).join("");
}

function renderReceivedTable() {
  const query = document.getElementById("giftSearch").value.trim().toLowerCase();
  const filter = document.getElementById("giftFilter").value;
  const filtered = received
    .filter(record => filter === "all" || record.occasion === filter)
    .filter(record => `${record.person} ${record.item} ${record.memo}`.toLowerCase().includes(query))
    .sort((a, b) => b.date.localeCompare(a.date));
  const root = document.getElementById("giftTable");
  if (!filtered.length) {
    root.innerHTML = emptyState("⌕", "該当する記録がありません", "検索条件を変えてみてください。");
    return;
  }
  root.innerHTML = `
    <div class="record-table-header"><span>お名前</span><span>日付</span><span>いただいたもの</span><span>金額</span><span>お返し</span><span></span></div>
    ${filtered.map(record => `
      <div class="record-row">
        <div class="person-cell"><span class="avatar">${escapeHtml(initial(record.person))}</span><div><strong>${escapeHtml(record.person)}</strong><span class="occasion">${escapeHtml(record.occasion)}</span></div></div>
        <span>${formatDate(record.date, { year: "numeric" })}</span>
        <span>${escapeHtml(record.item)}</span>
        <span class="amount">${formatMoney(record.amount)}</span>
        <span>${statusLabel(record)}</span>
        <button class="row-menu" data-delete-received="${record.id}" title="記録を削除">×</button>
      </div>`).join("")}`;
}

function renderSentTable() {
  const query = document.getElementById("sentSearch").value.trim().toLowerCase();
  const filter = document.getElementById("sentFilter").value;
  const filtered = sent
    .filter(record => filter === "all" || record.sentKind === filter)
    .filter(record => `${record.person} ${record.item} ${record.memo}`.toLowerCase().includes(query))
    .sort((a, b) => b.date.localeCompare(a.date));
  const root = document.getElementById("sentTable");
  if (!filtered.length) {
    root.innerHTML = emptyState("↑", "まだ贈った記録がありません", "「やりとりを記録」から贈ったものを追加できます。");
    return;
  }
  root.innerHTML = `
    <div class="record-table-header"><span>お名前</span><span>日付</span><span>贈ったもの</span><span>金額</span><span>理由</span><span></span></div>
    ${filtered.map(record => `
      <div class="record-row">
        <div class="person-cell"><span class="avatar">${escapeHtml(initial(record.person))}</span><div><strong>${escapeHtml(record.person)}</strong><span class="occasion">${escapeHtml(record.occasion)}</span></div></div>
        <span>${formatDate(record.date, { year: "numeric" })}</span>
        <span>${escapeHtml(record.item)}</span>
        <span class="amount">${formatMoney(record.amount)}</span>
        <span class="kind-badge">${sentKindLabel(record.sentKind)}</span>
        <button class="row-menu" data-delete-sent="${record.id}" title="記録を削除">×</button>
      </div>`).join("")}`;
}

function renderTimeline() {
  const root = document.getElementById("timelineList");
  const records = allRecords();
  if (!records.length) {
    root.innerHTML = emptyState("◇", "まだやりとりがありません", "記録すると、ここに時系列で並びます。");
    return;
  }
  root.innerHTML = records.map(record => `
    <div class="timeline-row ${record.direction}">
      <span class="timeline-date">${formatDate(record.date, { year: "numeric" })}</span>
      <div class="person-cell"><span class="avatar">${escapeHtml(initial(record.person))}</span><div><strong>${escapeHtml(record.person)}</strong><small>${record.direction === "received" ? "いただいた" : sentKindLabel(record.sentKind)}</small></div></div>
      <span>${escapeHtml(record.item)}・${escapeHtml(record.occasion)}</span>
      <strong class="amount">${formatMoney(record.amount)}</strong>
    </div>`).join("");
}

function suggestionSet(record) {
  const preferred = record.preference === "おまかせ" ? "カタログギフト" : record.preference;
  const map = {
    "お菓子": [["菓", "焼き菓子の詰め合わせ", "個包装で分けやすい定番"], ["甘", "季節の和菓子", "目上の方にも贈りやすい"], ["珈", "コーヒー＆スイーツ", "ご家族で楽しめるセット"]],
    "グルメ": [["米", "銘柄米 食べ比べ", "毎日の食卓で楽しめる"], ["旬", "産地直送グルメ", "季節感のあるごちそう"], ["出", "だし・調味料セット", "好みを選びにくい方にも"]],
    "日用品": [["布", "上質なタオルセット", "内祝いの定番"], ["香", "ハンドソープセット", "気軽で実用的"], ["暮", "暮らしの消耗品", "もらって困らない品"]],
    "カタログギフト": [["選", "カタログギフト", "好きな品を選んでもらえる"], ["食", "グルメカタログ", "食の好みが幅広い方に"], ["旅", "体験ギフト", "思い出を贈る選択肢"]],
    "お酒": [["酒", "日本酒 飲み比べ", "少量ずつ楽しめる"], ["麦", "クラフトビールセット", "華やかな贈りもの"], ["葡", "ワインギフト", "お祝いのお返しに"]]
  };
  return map[preferred] || map["カタログギフト"];
}

function renderReturns(pending) {
  const root = document.getElementById("returnCards");
  if (!pending.length) {
    root.innerHTML = `<div class="panel">${emptyState("✓", "お返し待ちはありません", "すべての「ありがとう」が届いています。")}</div>`;
    return;
  }
  root.innerHTML = pending.map(record => {
    const products = suggestionSet(record);
    return `
      <article class="return-card">
        <div class="return-summary">
          <span class="status-pill">${statusLabel(record)}</span>
          <h3>${escapeHtml(record.person)}</h3>
          <p>${formatDate(record.date)}に ${escapeHtml(record.item)}（${formatMoney(record.amount)}）</p>
          <div class="return-budget"><small>お返しの目安（1/3〜半額）</small><strong>${budgetRange(record.amount)}</strong></div>
          <button class="primary-button full-return" data-start-return="${record.id}">お返しを記録する</button>
        </div>
        <div>
          <div class="panel-header"><div><p class="eyebrow">SUGGESTIONS</p><h2>${escapeHtml(record.preference || "おまかせ")}から選ぶ</h2></div></div>
          <div class="return-products">
            ${products.map(product => {
              const price = record.amount ? Math.round((record.amount * .4) / 500) * 500 : 3000;
              const query = encodeURIComponent(`${product[1]} ギフト ${price}円`);
              return `<div class="product"><div class="product-visual">${product[0]}</div><h4>${product[1]}</h4><p>${product[2]}・${formatMoney(price)}前後</p><a href="https://search.rakuten.co.jp/search/mall/${query}/" target="_blank" rel="noopener">楽天で候補を見る →</a></div>`;
            }).join("")}
          </div>
        </div>
      </article>`;
  }).join("");
}

function renderPeople() {
  const grouped = allRecords().reduce((acc, record) => {
    acc[record.person] ||= [];
    acc[record.person].push(record);
    return acc;
  }, {});
  document.getElementById("peopleGrid").innerHTML = Object.entries(grouped).map(([name, records]) => {
    const receivedTotal = records.filter(record => record.direction === "received").reduce((sum, record) => sum + Number(record.amount || 0), 0);
    const sentTotal = records.filter(record => record.direction === "sent").reduce((sum, record) => sum + Number(record.amount || 0), 0);
    return `<article class="person-card">
      <span class="avatar">${escapeHtml(initial(name))}</span>
      <h3>${escapeHtml(name)}</h3>
      <p>${escapeHtml(records[0].relationship)}・やりとり ${records.length}件</p>
      <div class="person-history"><span>いただいた<br><strong>${formatMoney(receivedTotal)}</strong></span><span>贈った<br><strong>${formatMoney(sentTotal)}</strong></span></div>
    </article>`;
  }).join("");
}

function emptyState(icon, title, copy) {
  return `<div class="empty-state"><span>${icon}</span><h3>${title}</h3><p>${copy}</p></div>`;
}

function switchView(view) {
  document.querySelectorAll(".view").forEach(element => element.classList.toggle("active", element.id === `view-${view}`));
  document.querySelectorAll(".nav-item").forEach(element => element.classList.toggle("active", element.dataset.view === view));
  const titles = { home: "おかえりなさい", gifts: "いただいたもの", sent: "贈ったもの", returns: "お返し待ち", timeline: "すべてのやりとり", people: "お付き合い", settings: "設定" };
  document.getElementById("pageTitle").textContent = titles[view] || "おくり帖";
  history.replaceState(null, "", `#${view}`);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setRecordType(direction) {
  const form = document.getElementById("giftForm");
  form.elements.direction.value = direction;
  document.querySelectorAll(".record-type").forEach(button => button.classList.toggle("active", button.dataset.recordType === direction));
  document.querySelectorAll(".received-only").forEach(element => { element.hidden = direction !== "received"; });
  document.querySelectorAll(".sent-only").forEach(element => { element.hidden = direction !== "sent"; });
  document.getElementById("personLabel").textContent = direction === "received" ? "どなたから？" : "どなたへ？";
  document.getElementById("dateLabel").textContent = direction === "received" ? "いただいた日" : "贈った日";
  document.getElementById("itemLabel").textContent = direction === "received" ? "いただいたもの" : "贈ったもの";
  document.getElementById("dialogTitle").textContent = direction === "received" ? "いただいたものを記録" : "贈ったものを記録";
  form.elements.person.placeholder = direction === "received" ? "例：田中 一郎さん" : "例：鈴木 花子さん";
  form.elements.namedItem("item").placeholder = direction === "received" ? "例：ご祝儀、ハム詰め合わせ" : "例：内祝い、誕生日プレゼント";
}

function refreshLinkedOptions(selectedId = "") {
  const select = document.getElementById("linkedGiftSelect");
  select.innerHTML = `<option value="">紐づけない</option>${pendingReceived().map(record =>
    `<option value="${record.id}" ${record.id === selectedId ? "selected" : ""}>${escapeHtml(record.person)}｜${escapeHtml(record.item)}｜${formatDate(record.date)}</option>`
  ).join("")}`;
}

function openDialog(options = {}) {
  const form = document.getElementById("giftForm");
  form.reset();
  form.elements.date.value = new Date().toISOString().slice(0, 10);
  if (options.occasion) form.elements.occasion.value = options.occasion;
  form.elements.dueDate.value = getSuggestedDue(form.elements.occasion.value, form.elements.date.value);
  setRecordType(options.direction || "received");
  refreshLinkedOptions(options.linkedGiftId || "");

  if (options.linkedGiftId) {
    const source = received.find(record => record.id === options.linkedGiftId);
    if (source) {
      form.elements.person.value = source.person;
      form.elements.relationship.value = source.relationship;
      form.elements.occasion.value = source.occasion;
      form.elements.sentKind.value = "return";
      form.elements.linkedGiftId.value = source.id;
    }
  }
  document.getElementById("giftDialog").showModal();
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => switchView(button.dataset.view)));
document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => switchView(button.dataset.go)));
document.querySelectorAll("[data-record-type]").forEach(button => button.addEventListener("click", () => setRecordType(button.dataset.recordType)));
document.getElementById("openAddButton").addEventListener("click", () => openDialog());
document.getElementById("welcomeAddButton").addEventListener("click", () => openDialog());
document.getElementById("seasonAddButton").addEventListener("click", () => openDialog({ direction: "sent", occasion: "お中元" }));
document.getElementById("closeDialog").addEventListener("click", () => document.getElementById("giftDialog").close());
document.getElementById("cancelDialog").addEventListener("click", () => document.getElementById("giftDialog").close());
document.getElementById("giftSearch").addEventListener("input", renderReceivedTable);
document.getElementById("giftFilter").addEventListener("change", renderReceivedTable);
document.getElementById("sentSearch").addEventListener("input", renderSentTable);
document.getElementById("sentFilter").addEventListener("change", renderSentTable);

const giftForm = document.getElementById("giftForm");
["occasion", "date"].forEach(name => giftForm.elements[name].addEventListener("change", () => {
  if (giftForm.elements.date.value) giftForm.elements.dueDate.value = getSuggestedDue(giftForm.elements.occasion.value, giftForm.elements.date.value);
}));

giftForm.addEventListener("submit", event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(giftForm));
  const common = {
    id: crypto.randomUUID(),
    person: data.person,
    date: data.date,
    occasion: data.occasion,
    relationship: data.relationship,
    item: data.item,
    amount: Number(data.amount || 0),
    address: data.address,
    memo: data.memo
  };

  if (data.direction === "received") {
    received.unshift({
      ...common,
      returnNeeded: data.returnNeeded,
      dueDate: data.dueDate,
      preference: data.preference,
      returned: data.returnNeeded === "false"
    });
    showToast(`${data.person}からのいただきものを記録しました`);
  } else {
    sent.unshift({
      ...common,
      sentKind: data.sentKind,
      linkedGiftId: data.linkedGiftId,
      deliveryMethod: data.deliveryMethod
    });
    if (data.sentKind === "return" && data.linkedGiftId) {
      const source = received.find(record => record.id === data.linkedGiftId);
      if (source) {
        source.returned = true;
        source.returnRecordId = common.id;
      }
    }
    showToast(`${data.person}へ贈ったものを記録しました`);
  }

  persist();
  renderAll();
  document.getElementById("giftDialog").close();
});

document.addEventListener("click", event => {
  const returnId = event.target.dataset.startReturn;
  if (returnId) openDialog({ direction: "sent", linkedGiftId: returnId });

  const receivedId = event.target.dataset.deleteReceived;
  if (receivedId) {
    const record = received.find(item => item.id === receivedId);
    if (record && confirm(`${record.person}からの記録を削除しますか？`)) {
      received = received.filter(item => item.id !== receivedId);
      sent = sent.map(item => item.linkedGiftId === receivedId ? { ...item, linkedGiftId: "" } : item);
      persist();
      renderAll();
      showToast("いただいた記録を削除しました");
    }
  }

  const sentId = event.target.dataset.deleteSent;
  if (sentId) {
    const record = sent.find(item => item.id === sentId);
    if (record && confirm(`${record.person}へ贈った記録を削除しますか？`)) {
      if (record.linkedGiftId) {
        const source = received.find(item => item.id === record.linkedGiftId);
        if (source) {
          source.returned = false;
          delete source.returnRecordId;
        }
      }
      sent = sent.filter(item => item.id !== sentId);
      persist();
      renderAll();
      showToast("贈った記録を削除しました");
    }
  }
});

document.getElementById("reminderDays").value = String(settings.reminderDays);
document.getElementById("reminderDays").addEventListener("change", event => {
  settings.reminderDays = Number(event.target.value);
  persist();
  renderAll();
  showToast(`期限の${settings.reminderDays}日前にお知らせします`);
});

document.getElementById("enableNotifications").addEventListener("click", async () => {
  if (!("Notification" in window)) {
    showToast("このブラウザは通知に対応していません");
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission === "granted") {
    new Notification("おくり帖", { body: "通知をオンにしました。お返し時期をお知らせします。" });
    showToast("通知をオンにしました");
  } else {
    showToast("ブラウザの設定から通知を許可できます");
  }
});

document.getElementById("notificationButton").addEventListener("click", () => {
  const urgent = pendingReceived().filter(record => daysUntil(record.dueDate) <= settings.reminderDays);
  showToast(urgent.length ? `お返し期限が近い記録が${urgent.length}件あります` : "新しいお知らせはありません");
  if (urgent.length) switchView("returns");
});

document.getElementById("cloudSetupButton").addEventListener("click", () => {
  if (!cloud.client) {
    showToast("通信の準備ができませんでした。ページを再読み込みしてください");
    return;
  }
  document.getElementById("authDialog").showModal();
});

document.getElementById("closeAuthDialog").addEventListener("click", () => {
  document.getElementById("authDialog").close();
});

document.getElementById("authForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = document.getElementById("authSubmitButton");
  const email = String(new FormData(form).get("email")).trim();

  button.disabled = true;
  button.textContent = "送信中…";
  const { error } = await cloud.client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: "https://thecore-ops.github.io/okuricho/" }
  });
  button.disabled = false;
  button.textContent = "ログインメールを送る";

  if (error) {
    console.error("Login link failed", error);
    const message = String(error.message || "").toLowerCase();
    if (error.status === 429 || message.includes("rate limit")) {
      showToast("メール送信の上限に達しました。1時間ほど待つか、運営者へご連絡ください");
    } else if (message.includes("not authorized") || message.includes("not allowed")) {
      showToast("このメールは現在送信対象外です。運営者のメール設定が必要です");
    } else {
      showToast("ログインメールを送れませんでした。運営者のメール設定を確認してください");
    }
    return;
  }
  form.reset();
  document.getElementById("authDialog").close();
  showToast("メールを送りました。「Sign in」→「アプリで開く」と進んでください");
});

document.getElementById("cloudLogoutButton").addEventListener("click", async () => {
  const { error } = await cloud.client.auth.signOut();
  if (error) {
    showToast("ログアウトできませんでした");
    return;
  }
  received = [];
  sent = [];
  localStorage.removeItem(RECEIVED_KEY);
  localStorage.removeItem(SENT_KEY);
  hasSavedLocalRecords = false;
  renderAll();
  showToast("ログアウトしました。再ログインすると記録を復元できます");
});

document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible" || !cloud.client || !cloud.user || !cloud.ready) return;
  const { data: { session } } = await cloud.client.auth.getSession();
  await applyCloudSession(session);
});

document.getElementById("exportButton").addEventListener("click", () => {
  const backup = { version: 2, exportedAt: new Date().toISOString(), received, sent, settings };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `おくり帖_バックアップ_${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  showToast("すべての記録を書き出しました");
});

document.getElementById("importInput").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const importedReceived = data.received || data.gifts;
    if (!Array.isArray(importedReceived)) throw new Error("invalid");
    received = importedReceived.map(record => ({ ...record, person: record.person || record.giver || "名前未記録" }));
    sent = Array.isArray(data.sent) ? data.sent : [];
    settings = { ...settings, ...(data.settings || {}) };
    persist();
    renderAll();
    showToast("バックアップを読み込みました");
  } catch {
    showToast("このバックアップは読み込めませんでした");
  }
  event.target.value = "";
});

document.getElementById("resetButton").addEventListener("click", () => {
  if (!confirm("すべての記録をサンプルデータに戻しますか？")) return;
  received = structuredClone(sampleReceived);
  sent = structuredClone(sampleSent);
  persist();
  renderAll();
  showToast("サンプルデータに戻しました");
});

const today = new Date();
document.getElementById("todayLabel").textContent = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric", month: "long", day: "numeric", weekday: "short"
}).format(today);

const initialView = location.hash.replace("#", "");
if (["home", "gifts", "sent", "returns", "timeline", "people", "settings"].includes(initialView)) switchView(initialView);
renderAll();
initializeCloud().catch(error => {
  console.error("Cloud initialization failed", error);
  setCloudStatus("クラウドを利用できません", false);
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
