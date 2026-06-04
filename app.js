const DISCOVERY_SCOPES = [
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
].join(" ");

const configuredClientId = window.MONIES_CONFIG?.googleClientId?.trim() || "";

const state = {
  accessToken: "",
  clientId: configuredClientId,
  tokenClient: null,
  spreadsheets: [],
  activeSpreadsheet: null,
  activeSheetTitle: "",
};

const els = {
  connectButton: document.querySelector("#connectButton"),
  disconnectButton: document.querySelector("#disconnectButton"),
  status: document.querySelector("#status"),
  searchInput: document.querySelector("#searchInput"),
  spreadsheetList: document.querySelector("#spreadsheetList"),
  activeSheetMeta: document.querySelector("#activeSheetMeta"),
  activeSheetTitle: document.querySelector("#activeSheetTitle"),
  openSheetLink: document.querySelector("#openSheetLink"),
  tabs: document.querySelector("#tabs"),
  tableWrap: document.querySelector("#tableWrap"),
};

window.addEventListener("load", () => {
  if (state.clientId) {
    initTokenClient();
  } else {
    setStatus("Google connection is not configured yet. Contact the app owner.", "error");
  }
});

els.connectButton.addEventListener("click", () => {
  if (!state.tokenClient) {
    setStatus("Google connection is not ready. Check config.js or try again in a moment.", "error");
    return;
  }

  state.tokenClient.requestAccessToken({
    prompt: state.accessToken ? "" : "consent",
  });
});

els.disconnectButton.addEventListener("click", () => {
  if (state.accessToken && window.google?.accounts?.oauth2) {
    google.accounts.oauth2.revoke(state.accessToken);
  }

  state.accessToken = "";
  state.spreadsheets = [];
  state.activeSpreadsheet = null;
  state.activeSheetTitle = "";

  els.connectButton.hidden = false;
  els.disconnectButton.hidden = true;
  els.searchInput.disabled = true;
  renderSpreadsheetList();
  renderEmptySheet();
  setStatus("Disconnected. Connect again when you are ready.");
});

els.searchInput.addEventListener("input", renderSpreadsheetList);

function initTokenClient() {
  if (!window.google?.accounts?.oauth2) {
    setStatus("Google auth is loading. If it stays here, check your network or content blockers.");
    window.setTimeout(initTokenClient, 500);
    return;
  }

  state.tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: state.clientId,
    scope: DISCOVERY_SCOPES,
    callback: handleTokenResponse,
    error_callback: (error) => {
      setStatus(error?.message || "Google sign-in was closed or blocked.", "error");
    },
  });

  els.connectButton.disabled = false;
}

async function handleTokenResponse(response) {
  if (response.error) {
    setStatus(response.error, "error");
    return;
  }

  state.accessToken = response.access_token;
  els.connectButton.hidden = true;
  els.disconnectButton.hidden = false;
  els.searchInput.disabled = false;
  setStatus("Connected. Loading spreadsheets...", "success");

  try {
    await loadSpreadsheets();
  } catch (error) {
    showApiError(error);
  }
}

async function loadSpreadsheets() {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
    fields: "files(id,name,modifiedTime,owners(displayName),webViewLink)",
    orderBy: "modifiedTime desc",
    pageSize: "100",
  });

  const data = await googleFetch(`https://www.googleapis.com/drive/v3/files?${params}`);
  state.spreadsheets = data.files || [];
  renderSpreadsheetList();

  if (!state.spreadsheets.length) {
    setStatus("Connected, but no Google Sheets files were found.");
    return;
  }

  setStatus(`Loaded ${state.spreadsheets.length} spreadsheet${state.spreadsheets.length === 1 ? "" : "s"}.`, "success");
}

function renderSpreadsheetList() {
  const search = els.searchInput.value.trim().toLowerCase();
  const filtered = state.spreadsheets.filter((sheet) => sheet.name.toLowerCase().includes(search));

  if (!filtered.length) {
    els.spreadsheetList.className = "spreadsheet-list empty";
    els.spreadsheetList.textContent = state.spreadsheets.length ? "No matches." : "No spreadsheets loaded.";
    return;
  }

  els.spreadsheetList.className = "spreadsheet-list";
  els.spreadsheetList.replaceChildren(
    ...filtered.map((spreadsheet) => {
      const button = document.createElement("button");
      const isActive = state.activeSpreadsheet?.id === spreadsheet.id;
      button.className = `spreadsheet-item${isActive ? " active" : ""}`;
      button.type = "button";
      button.innerHTML = `
        <strong>${escapeHtml(spreadsheet.name)}</strong>
        <span>${formatDate(spreadsheet.modifiedTime)}</span>
      `;
      button.addEventListener("click", () => selectSpreadsheet(spreadsheet));
      return button;
    }),
  );
}

async function selectSpreadsheet(spreadsheet) {
  state.activeSpreadsheet = spreadsheet;
  state.activeSheetTitle = "";
  renderSpreadsheetList();
  setStatus(`Opening ${spreadsheet.name}...`);

  els.activeSheetMeta.textContent = "Loading sheet tabs";
  els.activeSheetTitle.textContent = spreadsheet.name;
  els.openSheetLink.href = spreadsheet.webViewLink;
  els.openSheetLink.hidden = false;
  els.tabs.replaceChildren();
  els.tableWrap.className = "table-wrap empty";
  els.tableWrap.textContent = "Loading preview...";

  try {
    const metadata = await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheet.id}?fields=spreadsheetId,properties(title),sheets(properties(sheetId,title,index,gridProperties(rowCount,columnCount)))`,
    );

    state.activeSpreadsheet = {
      ...spreadsheet,
      metadata,
      sheetTabs: metadata.sheets?.map((sheet) => sheet.properties) || [],
    };

    renderTabs();

    if (state.activeSpreadsheet.sheetTabs.length) {
      await selectSheetTab(state.activeSpreadsheet.sheetTabs[0].title);
    } else {
      els.tableWrap.className = "table-wrap empty";
      els.tableWrap.textContent = "This spreadsheet has no visible sheets.";
    }
  } catch (error) {
    showApiError(error);
  }
}

function renderTabs() {
  const tabs = state.activeSpreadsheet?.sheetTabs || [];
  els.tabs.replaceChildren(
    ...tabs.map((sheet) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `tab-button${sheet.title === state.activeSheetTitle ? " active" : ""}`;
      button.textContent = sheet.title;
      button.addEventListener("click", () => selectSheetTab(sheet.title));
      return button;
    }),
  );
}

async function selectSheetTab(title) {
  state.activeSheetTitle = title;
  renderTabs();

  const range = `${quoteSheetTitle(title)}!A1:Z50`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${state.activeSpreadsheet.id}/values/${encodeURIComponent(range)}?majorDimension=ROWS`;
  setStatus(`Loading ${title}...`);

  try {
    const data = await googleFetch(url);
    renderTable(data.values || []);
    const tab = state.activeSpreadsheet.sheetTabs.find((item) => item.title === title);
    const rows = tab?.gridProperties?.rowCount || 0;
    const columns = tab?.gridProperties?.columnCount || 0;
    els.activeSheetMeta.textContent = `${title} · ${rows} rows · ${columns} columns`;
    setStatus(`Showing ${title}.`, "success");
  } catch (error) {
    showApiError(error);
  }
}

function renderTable(rows) {
  if (!rows.length) {
    els.tableWrap.className = "table-wrap empty";
    els.tableWrap.textContent = "This sheet is empty.";
    return;
  }

  const width = Math.max(...rows.map((row) => row.length));
  const normalized = rows.map((row) => Array.from({ length: width }, (_, index) => row[index] || ""));
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");
  const headingRow = document.createElement("tr");

  for (let index = 0; index < width; index += 1) {
    const th = document.createElement("th");
    th.textContent = columnName(index);
    headingRow.append(th);
  }

  thead.append(headingRow);

  normalized.forEach((row) => {
    const tr = document.createElement("tr");
    row.forEach((cell) => {
      const td = document.createElement("td");
      td.textContent = cell;
      tr.append(td);
    });
    tbody.append(tr);
  });

  table.append(thead, tbody);
  els.tableWrap.className = "table-wrap";
  els.tableWrap.replaceChildren(table);
}

async function googleFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${state.accessToken}`,
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data.error?.message || `Google API error ${response.status}`;
    throw new Error(message);
  }

  return data;
}

function renderEmptySheet() {
  els.activeSheetMeta.textContent = "No spreadsheet selected";
  els.activeSheetTitle.textContent = "Sheet preview";
  els.openSheetLink.hidden = true;
  els.tabs.replaceChildren();
  els.tableWrap.className = "table-wrap empty";
  els.tableWrap.textContent = "Select a spreadsheet to preview its first rows.";
}

function setStatus(message, type = "") {
  els.status.className = `status${type ? ` ${type}` : ""}`;
  els.status.textContent = message;
}

function showApiError(error) {
  console.error(error);
  setStatus(error.message || "Something went wrong with the Google API request.", "error");
}

function quoteSheetTitle(title) {
  return `'${title.replaceAll("'", "''")}'`;
}

function columnName(index) {
  let name = "";
  let current = index + 1;

  while (current > 0) {
    const modulo = (current - 1) % 26;
    name = String.fromCharCode(65 + modulo) + name;
    current = Math.floor((current - modulo) / 26);
  }

  return name;
}

function formatDate(value) {
  if (!value) return "Unknown date";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return entities[char];
  });
}
