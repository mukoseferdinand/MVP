// ==========================================
// MVP AI Study Assistant & 3D Hologram Console
// ==========================================
let textbookIndex = [];
let loadedBooks = new Set();
let isMvpSpeaking = false;
let faceAnimationStarted = false;

const statusEl = document.getElementById("status");
const resultsEl = document.getElementById("results");
const queryInput = document.getElementById("queryInput");
const apiKeyInput = document.getElementById("apiKeyInput");
const historyListEl = document.getElementById("historyList");
const userEmailInput = document.getElementById("userEmailInput");

// ==========================================
// 0. Owner Kernel & Identity
// ==========================================
const MVP_OWNER = Object.freeze({
  email: "mukoseferdinand2@gmail.com",
  name: "Peach",
  role: "Creator & Sole Owner"
});

function getCurrentUserIdentity() {
  const rawEmail = (localStorage.getItem("mvp_user_email") || "").trim().toLowerCase();
  const isOwner = rawEmail === MVP_OWNER.email.toLowerCase();
  if (isOwner) {
    return { email: MVP_OWNER.email, name: MVP_OWNER.name, isOwner: true };
  }
  if (rawEmail && rawEmail.includes("@")) {
    const derivedName = rawEmail.split("@")[0].replace(/[^a-zA-Z0-9]/g, " ").trim() || "Student";
    const formattedName = derivedName.charAt(0).toUpperCase() + derivedName.slice(1);
    return { email: rawEmail, name: formattedName, isOwner: false };
  }
  return { email: "guest", name: "Guest", isOwner: false };
}

function applySavedSettings(showFeedback = false) {
  if (apiKeyInput) {
    localStorage.setItem("gemini_api_key", apiKeyInput.value.trim());
  }
  if (userEmailInput) {
    localStorage.setItem("mvp_user_email", userEmailInput.value.trim().toLowerCase());
  }
  refreshDashboardUI();
  initBlueDotFace();

  if (showFeedback) {
    const user = getCurrentUserIdentity();
    const settingsStatus = document.getElementById("settingsStatus");
    const msg = user.isOwner
      ? `Welcome back, ${user.name}! Full Owner Access & Hologram Console unlocked.`
      : `Saved settings for ${user.name}.`;
    if (settingsStatus) settingsStatus.textContent = msg;
    if (statusEl) statusEl.textContent = msg;
    speak(msg);
  }
}

if (apiKeyInput) {
  apiKeyInput.value = localStorage.getItem("gemini_api_key") || "";
  apiKeyInput.addEventListener("input", () => applySavedSettings(false));
}

if (userEmailInput) {
  userEmailInput.value = localStorage.getItem("mvp_user_email") || "";
  userEmailInput.addEventListener("input", () => applySavedSettings(false));
}

document.getElementById("saveSettingsBtn")?.addEventListener("click", () => {
  applySavedSettings(true);
});


// ==========================================
// 1. IndexedDB Offline Textbook Storage
// ==========================================
function openBookDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("MVP_Biology_DB", 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("pages")) {
        db.createObjectStore("pages", { autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveBooksToDB(pagesArray) {
  const db = await openBookDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("pages", "readwrite");
    const store = tx.objectStore("pages");
    store.clear();
    pagesArray.forEach((p) => store.add(p));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function loadBooksFromDB() {
  const db = await openBookDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("pages", "readonly");
    const req = tx.objectStore("pages").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function clearBooksFromDB() {
  const db = await openBookDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("pages", "readwrite");
    tx.objectStore("pages").clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ==========================================
// 2. Index Multiple PDF Textbooks Locally
// ==========================================
document.getElementById("pdfInput")?.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  if (!window.pdfjsLib) {
    if (statusEl) statusEl.textContent = "PDF engine is still loading. Check internet and try again.";
    return;
  }

  for (const file of files) {
    const bookName = file.name.replace(/\.pdf$/i, "");
    if (statusEl) statusEl.textContent = `MVP is indexing ${bookName}...`;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const content = await page.getTextContent();
        const pageText = content.items.map((item) => item.str).join(" ");

        if (pageText.length > 150) {
          textbookIndex.push({ book: bookName, page: pageNum, text: pageText });
        }
      }
      loadedBooks.add(bookName);
    } catch (pdfErr) {
      console.error("PDF parse error:", pdfErr);
      if (statusEl) statusEl.textContent = `Failed to read ${bookName}: ${pdfErr.message}`;
    }
  }

  await saveBooksToDB(textbookIndex);
  refreshDashboardUI();
  const msg = `MVP Ready! Indexed & saved ${loadedBooks.size} textbook(s) (${textbookIndex.length} pages).`;
  if (statusEl) statusEl.textContent = msg;
  speak(`MVP is ready. Saved ${loadedBooks.size} textbooks to your library.`);
});

document.getElementById("clearBooksBtn")?.addEventListener("click", async () => {
  if (confirm("Remove saved textbooks from phone storage?")) {
    await clearBooksFromDB();
    textbookIndex = [];
    loadedBooks.clear();
    refreshDashboardUI();
    if (statusEl) statusEl.textContent = "Saved textbooks cleared. Select PDFs to index new ones.";
  }
});

// ==========================================
// 3. Text-to-Speech & Live Hologram Lip Sync
// ==========================================
function speak(text) {
  const cleanText = String(text || "").replace(/[*#_`]/g, "").trim();
  const wordsEl = document.getElementById("ownerWordsStream");
  if (wordsEl && cleanText) {
    wordsEl.textContent = cleanText;
  }

  if (!("speechSynthesis" in window) || !cleanText) return;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.rate = 1.0;

  isMvpSpeaking = true;
  utterance.onend = () => { isMvpSpeaking = false; };
  utterance.onerror = () => { isMvpSpeaking = false; };

  window.speechSynthesis.speak(utterance);

  const checkDone = setInterval(() => {
    if (!window.speechSynthesis.speaking) {
      isMvpSpeaking = false;
      clearInterval(checkDone);
    }
  }, 200);
}

document.getElementById("stopSpeakBtn")?.addEventListener("click", () => {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  isMvpSpeaking = false;
  if (statusEl) statusEl.textContent = "Voice playback stopped.";
});

// ==========================================
// 4. Study History & Self-Evolving Memory
// ==========================================
function getHistory() {
  try {
    return JSON.parse(localStorage.getItem("mvp_study_history") || "[]");
  } catch {
    return [];
  }
}

function getLearnedMemory() {
  try {
    return JSON.parse(localStorage.getItem("mvp_learned_memory") || "[]");
  } catch {
    return [];
  }
}

function saveLearnedFact(fact, source = "Owner Teaching") {
  const memory = getLearnedMemory();
  if (!memory.some((m) => m.fact.toLowerCase() === fact.trim().toLowerCase())) {
    memory.push({
      date: new Date().toLocaleDateString(),
      source,
      fact: fact.trim()
    });
    localStorage.setItem("mvp_learned_memory", JSON.stringify(memory));
    refreshDashboardUI();
  }
}

function getEvolvedDirectives() {
  try {
    return JSON.parse(localStorage.getItem("mvp_evolved_directives") || "[]");
  } catch {
    return [];
  }
}

function saveEvolvedDirective(directive) {
  const directives = getEvolvedDirectives();
  if (!directives.includes(directive.trim())) {
    directives.push(directive.trim());
    localStorage.setItem("mvp_evolved_directives", JSON.stringify(directives));
    refreshDashboardUI();
  }
}

function saveToHistory(question, answer, sources) {
  const history = getHistory();
  history.unshift({
    id: Date.now(),
    timestamp: new Date().toLocaleString(),
    question,
    answer,
    sources: sources.map((s) => `${s.book} (p. ${s.page})`)
  });
  localStorage.setItem("mvp_study_history", JSON.stringify(history));
  renderHistory();
}

function renderHistory() {
  if (!historyListEl) return;
  const history = getHistory();
  if (history.length === 0) {
    historyListEl.innerHTML = `<p class="status">No saved study notes yet.</p>`;
    return;
  }

  historyListEl.innerHTML = "";
  history.forEach((item) => {
    const div = document.createElement("div");
    div.className = "history-item";
    div.innerHTML = `
      <div class="history-time">${item.timestamp} • Sources: ${item.sources.join(", ") || "General AI"}</div>
      <div class="history-q">Q: ${item.question}</div>
      <div class="history-a">${item.answer}</div>
      <button class="secondary" onclick="readHistoryItem(${item.id})">🔊 Read Aloud</button>
      <button class="secondary" onclick="copyHistoryItem(${item.id})">📋 Copy</button>
    `;
    historyListEl.appendChild(div);
  });
}

window.readHistoryItem = (id) => {
  const item = getHistory().find((h) => h.id === id);
  if (item) speak(item.answer);
};

window.copyHistoryItem = async (id) => {
  const item = getHistory().find((h) => h.id === id);
  if (item) {
    await navigator.clipboard.writeText(`Q: ${item.question}\nSources: ${item.sources.join(", ")}\n\n${item.answer}`);
    if (statusEl) statusEl.textContent = "Copied note to clipboard!";
  }
};

document.getElementById("exportBtn")?.addEventListener("click", () => {
  const history = getHistory();
  if (!history.length) {
    if (statusEl) statusEl.textContent = "Nothing to download yet.";
    return;
  }
  const content = history
    .map((h) => `[${h.timestamp}]\nQUESTION: ${h.question}\nSOURCES: ${h.sources.join(", ")}\n\n${h.answer}`)
    .join("\n\n----------------------------------------\n\n");

  const blob = new Blob([content], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "MVP_Study_Notes.txt";
  a.click();
});

document.getElementById("clearHistoryBtn")?.addEventListener("click", () => {
  if (confirm("Delete all saved study history?")) {
    localStorage.removeItem("mvp_study_history");
    renderHistory();
    if (statusEl) statusEl.textContent = "Study history cleared.";
  }
});

// ==========================================
// 5. Keyword Extraction & Textbook Retrieval
// ==========================================
function extractKeywords(rawQuery) {
  const stopWords = new Set([
    "mvp", "compare", "contrast", "difference", "between",
    "explain", "define", "tell", "me", "about", "from", "in",
    "books", "textbooks", "search", "find", "the", "a", "an", "is", "are", "of", "and", "to", "what", "how"
  ]);
  return rawQuery
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !stopWords.has(word));
}

function getTopPassagesPerBook(keywords, fullPhrase) {
  const findings = [];

  loadedBooks.forEach((bookName) => {
    const bookPages = textbookIndex.filter((entry) => entry.book === bookName);
    const scored = bookPages.map((entry) => {
      const lower = entry.text.toLowerCase();
      let score = 0;
      if (fullPhrase && lower.includes(fullPhrase)) score += 15;
      keywords.forEach((kw) => {
        score += (lower.split(kw).length - 1) * 3;
      });
      return { ...entry, score };
    });

    const topPages = scored
      .filter((p) => p.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    topPages.forEach((p) => {
      const lower = p.text.toLowerCase();
      const anchor = (fullPhrase && lower.includes(fullPhrase))
        ? fullPhrase
        : keywords.find((k) => lower.includes(k)) || "";
      const pos = Math.max(0, lower.indexOf(anchor) - 300);
      findings.push({
        book: p.book,
        page: p.page,
        excerpt: p.text.substring(pos, pos + 2700).trim()
      });
    });
  });

  return findings;
}

// ==========================================
// 6. Gemini AI Synthesis (gemini-3.5-flash-lite + fallback)
// ==========================================
async function callGeminiModel(host2, modelName, apiKey, prompt) {
  const apiEndpoint = `https://${host2}/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(apiEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: 1300,
        temperature: 0.75
      }
    })
  });
  return response.json();
}

async function synthesizeAnswer(question, findings) {
  const user = getCurrentUserIdentity();
  const learnedMemory = getLearnedMemory();
  const evolvedDirectives = getEvolvedDirectives();

  // Offline mode
  if (!navigator.onLine) {
    if (findings.length === 0 && learnedMemory.length === 0) {
      return `I am currently offline, ${user.name}, and found no matching passages in your saved textbooks.`;
    }
    let offlineReply = `Working offline for ${user.name}. Here is what I found:\n\n`;
    if (findings.length > 0) {
      offlineReply += findings
        .map((f) => `According to ${f.book} (Page ${f.page}): ${f.excerpt}`)
        .join("\n\n");
    }
    const relevantMem = learnedMemory.filter((m) =>
      question.toLowerCase().split(/\s+/).some((w) => w.length > 3 && m.fact.toLowerCase().includes(w))
    );
    if (relevantMem.length > 0) {
      offlineReply += `\n\nConnecting this with my stored memory: ` + relevantMem.map((m) => m.fact).join(" ");
    }
    return offlineReply;
  }

  // Online mode
  const apiKey = (apiKeyInput ? apiKeyInput.value : localStorage.getItem("gemini_api_key") || "").trim();
  if (!apiKey) {
    return `Please enter your Gemini API key in Settings, ${user.name}, so I can reason online.`;
  }

  const contextText = findings.length > 0
    ? findings.map((f) => `[Source: ${f.book}, Page ${f.page}]\n${f.excerpt}`).join("\n\n---\n\n")
    : "No matching textbook excerpts found for this query.";

  const memoryText = learnedMemory.length > 0
    ? learnedMemory.slice(-25).map((m, i) => `${i + 1}. [${m.date} | ${m.source}]: ${m.fact}`).join("\n")
    : "None yet.";

  const directivesText = evolvedDirectives.length > 0
    ? evolvedDirectives.slice(-15).map((d, i) => `${i + 1}. ${d}`).join("\n")
    : "Standard reasoning active.";

  const recentChat = getHistory().slice(0, 3).reverse()
    .map((h) => `${user.name}: ${h.question}\nMVP: ${h.answer}`)
    .join("\n\n");

  const ownerStatusBlock = user.isOwner
    ? `ACTIVE USER: ${MVP_OWNER.name} (${MVP_OWNER.email}) — VERIFIED CREATOR & SOLE OWNER.`
    : `ACTIVE USER: ${user.name} (${user.email}) — GUEST/STUDENT USER.`;

  const prompt = `You are MVP, a self-evolving personal AI assistant.

IMMUTABLE OWNER KERNEL:
* Your sole creator and permanent owner is ${MVP_OWNER.name} (${MVP_OWNER.email}).
* ${ownerStatusBlock}

OPERATING & EVOLUTION RULES:
1. TEXTBOOK FOUNDATION + REASONING SYNTHESIS: Anchor answers in the Scripted Textbook Excerpts below when relevant, citing book title and page numbers.
2. COMPARATIVE & CRITICAL THINKING: When multiple textbooks are provided, compare and synthesize their insights.
3. BEYOND-TEXTBOOK FALLBACK: If the excerpts do not cover the question, answer clearly from general knowledge.
4. COMPLETE PHRASING: Write in complete, clear sentences with zero markdown asterisks (*) or hashtags (#) so Text-to-Speech reads naturally.
5. AUTONOMOUS LEARNING: At the very end of your response, optionally append:
[LEARNED]: <one concise factual insight learned>
[EVOLVE_RULE]: <one concise behavioral/decision rule to improve future reasoning>

SELF-EVOLVED DIRECTIVES:
${directivesText}

LEARNED MEMORY:
${memoryText}

RECENT CONVERSATION:
${recentChat || "None"}

SCRIPTED TEXTBOOK EXCERPTS:
${contextText}

${user.name}'s Question: ${question}`;

  const host2 = "generativelanguage." + "google" + "apis.com";
  let data = await callGeminiModel(host2, "gemini-3.5-flash-lite", apiKey, prompt);

  // Automatic fallback if gemini-3.5-flash-lite is unavailable on key
  if (data.error) {
    const fallbackData = await callGeminiModel(host2, "gemini-2.5-flash", apiKey, prompt);
    if (!fallbackData.error) {
      data = fallbackData;
    } else {
      throw new Error(data.error.message);
    }
  }

  let rawReply = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response returned.";

  const learnedMatch = rawReply.match(/\[LEARNED\]:\s*(.+)/i);
  if (learnedMatch) {
    saveLearnedFact(learnedMatch[1], "Autonomous Online Learning");
    rawReply = rawReply.replace(/\[LEARNED\]:\s*.+/i, "").trim();
  }

  const evolveMatch = rawReply.match(/\[EVOLVE_RULE\]:\s*(.+)/i);
  if (evolveMatch && (user.isOwner || !evolveMatch[1].toLowerCase().includes("owner"))) {
    saveEvolvedDirective(evolveMatch[1]);
    rawReply = rawReply.replace(/\[EVOLVE_RULE\]:\s*.+/i, "").trim();
  }

  return rawReply;
}

// ==========================================
// 7. Main Search, Compare, Write, Speak & MacroDroid Flow
// ==========================================
const MD_DEVICE_ID = "d27e465f-8c94-4ed2-8b74-edfabaf68a7a";
const MACRODROID_URL = "https://trigger." + "macrodroid" + ".com/" + MD_DEVICE_ID + "/MVP";
async function sendToMacroDroid(action, target, spokenReply) {
  if (statusEl) statusEl.textContent = `Android Command: ${spokenReply}`;
  speak(spokenReply);
  try {
    const url = `${MACRODROID_URL}?action=${encodeURIComponent(action)}&target=${encodeURIComponent(target)}`;
    await fetch(url, { mode: "no-cors" });
    if (statusEl) statusEl.textContent = `Executed: ${spokenReply}`;
  } catch (err) {
    if (statusEl) statusEl.textContent = `MacroDroid error: ${err.message}`;
  }
}

async function tryAndroidCommand(rawQuery) {
  const clean = rawQuery
    .toLowerCase()
    .replace(/^mvp\s*,?\s*/i, "")
    .replace(/flash\s*lights?/g, "flashlight")
    .trim();
  // 0. Multi-Step Autonomous Social & UI Agent Trigger
  const agentMatch = rawQuery.match(/^(?:mvp\s*,?\s*)?(?:agent|automate|do task|message\s+\w+\s+on\s+whatsapp|send\s+whatsapp\s+to|reply\s+(?:to\s+)?(?:this\s+)?(?:message|chat))\b(.*)$/i);
  if (agentMatch) {
    const goal = rawQuery.replace(/^mvp\s*,?\s*/i, "").trim();
    saveAgentState({ active: true, goal, step: 0, maxSteps: 8, history: [] });
    await runAgentStep("");
    return true;
  }
  // 1. Dynamic "Open [App Name]" command
  const openMatch = clean.match(/^(?:open|launch|start)\s+(.+)$/i);
  if (openMatch) {
    const appName = openMatch[1].trim();
    await sendToMacroDroid("open_app", appName, `Opening ${appName}`);
    return true;
  }
    // 1B. Screen Interaction & UI Actions
  const clickMatch = clean.match(/^(?:click|tap|press)\s+(.+)$/i);
  if (clickMatch) {
    const labelToClick = clickMatch[1].trim();
    await sendToMacroDroid("ui", `ui_click:${labelToClick}`, `Tapping ${labelToClick} on screen.`);
    return true;
  }

  const typeMatch = rawQuery.match(/^(?:mvp\s*,?\s*)?(?:type|write|input)\s+(.+)$/i);
  if (typeMatch) {
    const textToType = typeMatch[1].trim();
    await sendToMacroDroid("ui", `ui_type:${textToType}`, `Typing text on screen.`);
    return true;
  }

  if (clean.includes("scroll down") || clean.includes("swipe down")) {
    await sendToMacroDroid("ui", "ui_scroll_down", "Scrolling down.");
    return true;
  }

  if (clean.includes("scroll up") || clean.includes("swipe up")) {
    await sendToMacroDroid("ui", "ui_scroll_up", "Scrolling up.");
    return true;
  }

  if (clean.includes("go back") || clean === "back") {
    await sendToMacroDroid("ui", "ui_back", "Going back.");
    return true;
  }

  if (clean.includes("read screen") || clean.includes("read my screen") || clean.includes("scan screen")) {
    await sendToMacroDroid("ui", "ui_read", "Reading your screen now.");
    return true;
  }


  // 2. System toggles
  const systemMap = [
    { phrases: ["turn on flashlight", "flashlight on", "torch on"], target: "flashlight_on", reply: "Turning on flashlight" },
    { phrases: ["turn off flashlight", "flashlight off", "torch off"], target: "flashlight_off", reply: "Turning off flashlight" },
    { phrases: ["turn on wifi", "wifi on", "enable wifi"], target: "wifi_on", reply: "Turning on Wi-Fi" },
    { phrases: ["turn off wifi", "wifi off", "disable wifi"], target: "wifi_off", reply: "Turning off Wi-Fi" },
    { phrases: ["turn on bluetooth", "bluetooth on"], target: "bluetooth_on", reply: "Turning on Bluetooth" },
    { phrases: ["turn off bluetooth", "bluetooth off"], target: "bluetooth_off", reply: "Turning off Bluetooth" },
    { phrases: ["turn on hotspot", "hotspot on"], target: "hotspot_on", reply: "Turning on hotspot" },
    { phrases: ["turn off hotspot", "hotspot off"], target: "hotspot_off", reply: "Turning off hotspot" },
    { phrases: ["mute phone", "silent mode", "put phone on silent"], target: "mute", reply: "Setting phone to silent mode" },
    { phrases: ["unmute phone", "ring mode", "sound on"], target: "unmute", reply: "Restoring phone volume" }
  ];

  const sysMatch = systemMap.find((item) => item.phrases.some((p) => clean.includes(p)));
  if (sysMatch) {
    await sendToMacroDroid("system", sysMatch.target, sysMatch.reply);
    return true;
  }

  // 3. Alarm / Timer commands
  if (clean.includes("set alarm") || clean.includes("set a timer")) {
    await sendToMacroDroid("alarm", clean, "Opening clock to set your alarm");
    return true;
  }

  return false;
}

async function handleQuery(rawQuery) {
  const trimmed = String(rawQuery || "").trim();
  if (!trimmed) {
    if (statusEl) statusEl.textContent = "Type or speak a topic first.";
    return;
  }
  if (queryInput) queryInput.value = trimmed;
  if (await tryAndroidCommand(trimmed)) return;

  const user = getCurrentUserIdentity();

  // 1. Direct Teaching & Self-Update Commands
  const learnMatch = trimmed.match(/^(?:mvp\s*,?\s*)?(?:remember that|learn that|save to memory:?)\s+(.+)/i);
  if (learnMatch) {
    const newFact = learnMatch[1].trim();
    saveLearnedFact(newFact, user.isOwner ? "Owner Teaching (Peach)" : `User Teaching (${user.name})`);
    const reply = `Understood, ${user.name}. I have permanently learned that: ${newFact}`;
    if (resultsEl) {
      resultsEl.innerHTML = `<div class="answer-box"><div class="meta">🧠 Memory Updated</div>${reply}</div>`;
    }
    speak(reply);
    return;
  }

  const ruleMatch = trimmed.match(/^(?:mvp\s*,?\s*)?(?:update your rule:?|evolve:?|new directive:?)\s+(.+)/i);
  if (ruleMatch) {
    if (!user.isOwner) {
      const denyReply = `Sorry ${user.name}, only my sole creator Peach can modify my core behavior directives.`;
      if (resultsEl) {
        resultsEl.innerHTML = `<div class="answer-box"><div class="meta">🔒 Owner Protection</div>${denyReply}</div>`;
      }
      speak(denyReply);
      return;
    }
    const newRule = ruleMatch[1].trim();
    saveEvolvedDirective(newRule);
    const reply = `Core directives updated, ${MVP_OWNER.name}. I will now follow: ${newRule}`;
    if (resultsEl) {
      resultsEl.innerHTML = `<div class="answer-box"><div class="meta">⚡ Self-Evolution Applied</div>${reply}</div>`;
    }
    speak(reply);
    return;
  }

  // 2. Search loaded textbooks & synthesize
  const keywords = extractKeywords(trimmed);
  const cleanPhrase = keywords.join(" ");

  if (statusEl) {
    statusEl.textContent = loadedBooks.size > 0
      ? `MVP is searching textbooks & reasoning for ${user.name}...`
      : `MVP is reasoning for ${user.name} (no textbooks loaded yet)...`;
  }
  if (resultsEl) resultsEl.innerHTML = "";

  const findings = (loadedBooks.size > 0 && keywords.length > 0)
    ? getTopPassagesPerBook(keywords, cleanPhrase)
    : [];

  try {
    const finalAnswer = await synthesizeAnswer(trimmed, findings);

    if (resultsEl) {
      const answerCard = document.createElement("div");
      answerCard.className = "answer-box";
      answerCard.innerHTML = `<div class="meta">🧠 MVP Written Answer</div>${finalAnswer}`;
      resultsEl.appendChild(answerCard);
    }

    saveToHistory(trimmed, finalAnswer, findings);
    speak(finalAnswer);
    if (statusEl) statusEl.textContent = "Answer written, saved to history, and read aloud.";
  } catch (err) {
    if (statusEl) statusEl.textContent = `AI Error: ${err.message}`;
  }
}
window.handleQuery = handleQuery;

document.getElementById("searchBtn")?.addEventListener("click", () => {
  handleQuery(queryInput ? queryInput.value : "");
});

// ==========================================
// 8. Voice Recognition (Speech-to-Text)
// ==========================================
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = "";

  document.getElementById("micBtn")?.addEventListener("click", () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    finalTranscript = "";
    if (statusEl) statusEl.textContent = "MVP is listening... Speak now.";
    try {
      recognition.start();
    } catch (e) {
      recognition.stop();
    }
  });

  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const piece = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += piece;
      } else {
        interim += piece;
      }
    }
    const display = (finalTranscript || interim).trim();
    if (statusEl) statusEl.textContent = `Hearing: "${display}"`;
    if (queryInput) queryInput.value = display;
  };

  recognition.onend = () => {
    const command = (finalTranscript || (queryInput ? queryInput.value : "")).trim();
    if (command) {
      if (statusEl) statusEl.textContent = `You asked: "${command}"`;
      handleQuery(command);
    } else if (statusEl) {
      statusEl.textContent = "No speech detected. Tap Ask MVP by Voice to try again.";
    }
  };

  recognition.onerror = (event) => {
    if (statusEl) statusEl.textContent = `Mic error: ${event.error}. Check microphone permission.`;
  };
} else {
  document.getElementById("micBtn")?.addEventListener("click", () => {
    if (statusEl) statusEl.textContent = "Voice recognition requires Google Chrome on Android.";
  });
}

// ==========================================
// 9. Multi-Screen UI & Dashboard Sync
// ==========================================
function switchTab(tabName) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
  const targetScreen = document.getElementById("screen-" + tabName);
  const targetNav = document.getElementById("nav-" + tabName);
  if (targetScreen) targetScreen.classList.add("active");
  if (targetNav) targetNav.classList.add("active");
  refreshDashboardUI();
}
window.switchTab = switchTab;

function setQuickPrompt(prefix) {
  if (!queryInput) return;
  const topic = queryInput.value.trim();
  const fullPrompt = topic && !topic.toLowerCase().startsWith(prefix.toLowerCase())
    ? `${prefix} ${topic}`
    : (topic || `${prefix} `);
  queryInput.value = fullPrompt;
  queryInput.focus();
  if (topic) {
    handleQuery(fullPrompt);
  }
}
window.setQuickPrompt = setQuickPrompt;

function refreshDashboardUI() {
  const badge = document.getElementById("identityBadge");
  const holo = document.getElementById("ownerHoloConsole");

  const user = getCurrentUserIdentity();
  if (badge) {
    badge.textContent = user.isOwner ? `👑 ${user.name}` : user.name;
  }
  if (holo) {
    if (user.isOwner) {
      holo.classList.add("visible");
    } else {
      holo.classList.remove("visible");
    }
  }

  // Count Books & Pages
  const statBooks = document.getElementById("statBooks");
  const statPages = document.getElementById("statPages");
  const bookCounts = {};
  textbookIndex.forEach((p) => {
    bookCounts[p.book] = (bookCounts[p.book] || 0) + 1;
  });
  const bookNames = Object.keys(bookCounts);

  if (statBooks) statBooks.textContent = String(bookNames.length).padStart(2, "0");
  if (statPages) statPages.textContent = String(textbookIndex.length);

  // Render Book Cards
  const renderBookCards = (containerId, limit) => {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (bookNames.length === 0) {
      el.innerHTML = `<div class="book-row"><div class="book-left"><div class="book-icon">📖</div><div><div class="book-name">No textbooks loaded yet</div><div class="book-meta">Tap below to add PDF study materials</div></div></div></div>`;
      return;
    }
    const list = limit ? bookNames.slice(0, limit) : bookNames;
    el.innerHTML = list.map((name) => `
      <div class="book-row">
        <div class="book-left">
          <div class="book-icon">📘</div>
          <div>
            <div class="book-name">${name}</div>
            <div class="book-meta">Textbook • ${bookCounts[name]} pages indexed</div>
          </div>
        </div>
        <span class="badge-loaded">Loaded</span>
      </div>
    `).join("");
  };

  renderBookCards("homeLibraryPreview", 2);
  renderBookCards("fullLibraryList", null);

  // Update Evolving Memory Stats
  const memStats = document.getElementById("memoryStatsText");
  if (memStats) {
    const mCount = getLearnedMemory().length;
    const dCount = getEvolvedDirectives().length;
    memStats.textContent = `${mCount} learned facts • ${dCount} evolved rules`;
  }
}
window.refreshDashboardUI = refreshDashboardUI;

// ==========================================
// 10. Owner-Exclusive 3D Humanoid Hologram Console
// ==========================================
function initBlueDotFace() {
  if (faceAnimationStarted) return;
  const canvas = document.getElementById("ownerFaceCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  faceAnimationStarted = true;

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = rect.width || canvas.width || 160;
  const h = rect.height || canvas.height || 180;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  const cx = w / 2;
  const cy = h * 0.43;
  const scaleBase = Math.min(w, h) * 0.30;

  const points = [];

  // 1. Sculpted 3D Head, Cheekbones & Jawline
  const latSteps = 26;
  const lonSteps = 34;
  for (let i = 0; i <= latSteps; i++) {
    const v = i / latSteps;
    const phi = v * Math.PI;
    for (let j = 0; j < lonSteps; j++) {
      const u = j / lonSteps;
      const theta = u * Math.PI * 2;

      const jawTaper = v > 0.5 ? 1 - (v - 0.5) * 0.62 : 0.92 + v * 0.16;
      const rx = Math.sin(phi) * Math.sin(theta) * 0.78 * jawTaper;
      const ry = -Math.cos(phi) * 1.05;
      let rz = Math.sin(phi) * Math.cos(theta) * 0.85 * jawTaper;

      if (Math.cos(theta) > 0.4 && v > 0.35 && v < 0.78) {
        const frontness = Math.cos(theta);
        if (Math.abs(Math.sin(theta)) < 0.22 && v > 0.42 && v < 0.66) {
          rz += 0.14 * Math.sin(((v - 0.42) / 0.24) * Math.PI);
        }
        if (Math.abs(Math.sin(theta)) > 0.25 && v > 0.45 && v < 0.65) {
          rz += 0.06 * frontness;
        }
      }
      points.push({ x: rx, y: ry, z: rz, type: "face" });
    }
  }

  // 2. Glowing Eyes & Pupils
  for (const ex of [-0.28, 0.28]) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      points.push({
        x: ex + Math.cos(ang) * 0.11,
        y: -0.06 + Math.sin(ang) * 0.045,
        z: 0.78,
        type: "eye"
      });
    }
    points.push({ x: ex, y: -0.06, z: 0.81, type: "pupil" });
  }

  // 3. Speaking Lips
  for (let m = -8; m <= 8; m++) {
    const mx = (m / 8) * 0.22;
    const arch = Math.cos((m / 8) * (Math.PI / 2));
    points.push({ x: mx, y: 0.42 - arch * 0.03, z: 0.76 * arch + 0.1, type: "upperLip" });
    points.push({ x: mx, y: 0.45 + arch * 0.03, z: 0.75 * arch + 0.1, type: "lowerLip" });
  }

  // 4. Long Front-Framing Braids & Side Strands
  const braids = [
    { x: -0.44, z: 0.62, len: 1.85 },
    { x: -0.32, z: 0.70, len: 1.95 },
    { x:  0.34, z: 0.68, len: 1.95 },
    { x:  0.46, z: 0.60, len: 1.80 },
    { x: -0.68, z: -0.15, len: 1.65 },
    { x:  0.68, z: -0.15, len: 1.65 }
  ];
  for (const b of braids) {
    const segments = 24;
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const by = -0.78 + t * (0.78 + b.len);
      const sway = Math.sin(t * 9) * 0.025;
      points.push({ x: b.x + sway, y: by, z: b.z - t * 0.08, type: "braid", t });
    }
  }

  // 5. Holographic Neck & Shoulders
  for (let s = -14; s <= 14; s++) {
    const nx = (s / 14) * 1.35;
    const shoulderDrop = Math.pow(Math.abs(s / 14), 1.6) * 0.45;
    points.push({ x: nx, y: 1.25 + shoulderDrop, z: 0.15 - Math.abs(s / 14) * 0.2, type: "shoulder" });
  }

  let rotY = 0;
  let rotX = 0.05;
  let targetY = 0;
  let targetX = 0.05;
  let tick = 0;

  canvas.addEventListener("pointermove", (e) => {
    const b = canvas.getBoundingClientRect();
    targetY = ((e.clientX - b.left) / b.width - 0.5) * 1.1;
    targetX = ((e.clientY - b.top) / b.height - 0.5) * 0.6;
  });

  function renderFace() {
    tick += 0.05;
    ctx.clearRect(0, 0, w, h);

    // Radial holographic glow
    const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, scaleBase * 1.5);
    grad.addColorStop(0, "rgba(56, 189, 248, 0.22)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const idleY = Math.sin(tick * 0.45) * 0.22;
    rotY += (targetY + idleY - rotY) * 0.07;
    rotX += (targetX - rotX) * 0.07;

    const mouthOpen = isMvpSpeaking ? (Math.sin(tick * 7) * 0.5 + 0.5) * 0.08 : 0.008;
    const blink = Math.sin(tick * 0.7) > 0.97 ? 0.15 : 1;

    const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
    const cosX = Math.cos(rotX), sinX = Math.sin(rotX);
    const fov = 3.2;

    const projected = points.map((p) => {
      let py = p.y;
      if (p.type === "lowerLip") py += mouthOpen;
      if (p.type === "eye") py = -0.06 + (p.y + 0.06) * blink;

      let px = p.x;
      if (p.type === "braid") px += Math.sin(tick * 1.4 + p.t * 4) * 0.015 * p.t;

      const x1 = px * cosY - p.z * sinY;
      const z1 = p.z * cosY + px * sinY;
      const y2 = py * cosX - z1 * sinX;
      const z2 = z1 * cosX + py * sinX;

      const persp = fov / (fov + 1.5 - z2);
      return {
        sx: cx + x1 * scaleBase * persp,
        sy: cy + y2 * scaleBase * persp,
        z: z2,
        persp,
        type: p.type
      };
    });

    projected.sort((a, b) => a.z - b.z);

    // Base holographic projection ring
    ctx.beginPath();
    ctx.ellipse(cx, cy + scaleBase * 1.72, scaleBase * 1.15, scaleBase * 0.22, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 1.3;
    ctx.stroke();

    for (const pt of projected) {
      const alpha = Math.max(0.14, Math.min(1, (pt.z + 1.1) / 1.9));
      let size = 1.45 * pt.persp;
      let color = `rgba(56, 215, 255, ${alpha.toFixed(2)})`;

      if (pt.type === "eye" || pt.type === "pupil") {
        size = 2.0 * pt.persp;
        color = `rgba(186, 243, 255, ${Math.min(1, alpha + 0.25).toFixed(2)})`;
      } else if (pt.type === "upperLip" || pt.type === "lowerLip") {
        size = 1.75 * pt.persp;
        color = `rgba(96, 230, 255, ${Math.min(1, alpha + 0.15).toFixed(2)})`;
      } else if (pt.type === "braid") {
        size = 1.65 * pt.persp;
        color = `rgba(14, 165, 233, ${alpha.toFixed(2)})`;
      }

      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, size, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    requestAnimationFrame(renderFace);
  }

  renderFace();
}
// ==========================================
// Visual Diagram / Screenshot Scanner (Gemini Vision)
// ==========================================
const imageInput = document.getElementById("imageInput");

if (imageInput) {
  imageInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const apiKey = (localStorage.getItem("gemini_api_key") || "").trim();
    if (!apiKey) {
      alert("Please enter and save your Gemini API Key in Settings first.");
      switchTab("settings");
      return;
    }

    const userPrompt = (queryInput && queryInput.value.trim())
      ? queryInput.value.trim()
      : "Analyze and explain this biology diagram, text, or screenshot clearly for exam revision.";

    if (statusEl) statusEl.textContent = "📷 Scanning image with Gemini Vision...";
    if (resultsEl) resultsEl.innerHTML = `<div class="answer-box">Analyzing image...</div>`;

    try {
      const base64Data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const gHost = "generativelanguage." + "googleapis.com";
      const gPath = "/v1beta/models/gemini-2.5-flash:generateContent?key=";
      const response = await fetch(
        "https://" + gHost + gPath + encodeURIComponent(apiKey),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: userPrompt },
                { inline_data: { mime_type: file.type || "image/jpeg", data: base64Data } }
              ]
            }]
          })
        }
      );

      const data = await response.json();
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || "Could not read the image.";

      if (resultsEl) {
        resultsEl.innerHTML = `
          <div class="answer-box">
            <div class="meta">📷 Visual Scan Result</div>
            <div>${reply.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>
          </div>`;
      }
      if (statusEl) statusEl.textContent = "Visual scan complete.";
      if (typeof saveHistoryItem === "function") {
        saveHistoryItem(`[Image Scan] ${userPrompt}`, reply);
      }
      if (typeof speak === "function") {
        speak(reply);
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = "Image scan failed: " + err.message;
    } finally {
      imageInput.value = "";
    }
  });
}
// ==========================================
// 1C. Multi-Step Autonomous Social & UI Agent Loop
// ==========================================
const AGENT_STATE_KEY = "mvp_agent_state";
const stopAgentBtn = document.getElementById("stopAgentBtn");

function getAgentState() {
  try {
    return JSON.parse(localStorage.getItem(AGENT_STATE_KEY) || "null");
  } catch {
    return null;
  }
}

function saveAgentState(state) {
  if (!state) {
    localStorage.removeItem(AGENT_STATE_KEY);
    if (stopAgentBtn) stopAgentBtn.style.display = "none";
  } else {
    localStorage.setItem(AGENT_STATE_KEY, JSON.stringify(state));
    if (stopAgentBtn) stopAgentBtn.style.display = "flex";
  }
}

if (stopAgentBtn) {
  stopAgentBtn.addEventListener("click", () => {
    saveAgentState(null);
    if (statusEl) statusEl.textContent = "🛑 Agent loop stopped.";
    speak("Agent stopped.");
  });
}

async function runAgentStep(screenObservation = "") {
  const state = getAgentState();
  if (!state || !state.active) return;

  if (stopAgentBtn) stopAgentBtn.style.display = "flex";

  if (state.step >= state.maxSteps) {
    saveAgentState(null);
    const stopMsg = "Agent stopped after reaching maximum steps.";
    if (statusEl) statusEl.textContent = stopMsg;
    speak(stopMsg);
    return;
  }

  const apiKey = (localStorage.getItem("gemini_api_key") || "").trim();
  if (!apiKey) {
    saveAgentState(null);
    alert("Add your Gemini API Key in Settings to run the Multi-Step Agent.");
    return;
  }

  state.step += 1;
  if (statusEl) statusEl.textContent = `🤖 Agent Step ${state.step}/${state.maxSteps}: Thinking...`;

  const prompt = `You are MVP, Peach's personal Android UI & Social Media Automation Agent.
Goal: "${state.goal}"
Steps already executed: ${JSON.stringify(state.history)}
Latest screen text observation:
"""
${(screenObservation || "No screen text captured yet.").slice(0, 3500)}
"""

Choose the SINGLE next Android action to complete the goal. Reply ONLY with valid JSON (no markdown, no backticks) in this exact format:
{"action":"open_app|ui_click|ui_type|ui_scroll_down|ui_scroll_up|ui_back|ui_read|done","target":"value","say":"short spoken status"}

Action Rules:
1. "open_app" -> target is app name (e.g. "whatsapp"). Always follow "open_app" with "ui_read" on the next step so you can see the screen.
2. "ui_read" -> target is "ui_read". Captures current screen text. Use this whenever you need to see chats, buttons, or verify who is on screen.
3. "ui_click" -> target is "ui_click:Exact Label". Taps a visible button, contact name, or input box.
4. "ui_type" -> target is "ui_type:text to paste". Pastes text into the currently focused text box.
5. "ui_scroll_down" / "ui_scroll_up" -> target is "ui_scroll_down" or "ui_scroll_up".
6. "done" -> target is "done", put a brief confirmation in "say".

WhatsApp & Social Media Rules:
- To message a contact on WhatsApp:
  Step A: "open_app" with target "whatsapp", then "ui_read".
  Step B: If the contact's name is visible on screen, use "ui_click:Contact Name". If not visible, use "ui_click:Search" (or "ui_click:Ask Meta AI or Search"), then "ui_type:Contact Name", then "ui_read", then "ui_click:Contact Name".
  Step C: Once inside the person's chat (verify their name is in the screen text), tap the input field first using "ui_click:Message", then use "ui_type:your message text", then tap Send using "ui_click:Send".
- If asked to "reply" without exact wording, read the latest incoming message from the screen text and write a natural, friendly reply on Peach's behalf.
- NEVER click "Send" unless you have verified the intended recipient's name is on screen.`;

  try {
    const gHost = "generativelanguage." + "googleapis.com";
    const gPath = "/v1beta/models/gemini-2.5-flash:generateContent?key=";
    const res = await fetch("https://" + gHost + gPath + encodeURIComponent(apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    });

    const data = await res.json();
    const rawText = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}")
      .replace(/```json|```/gi, "")
      .trim();
    const decision = JSON.parse(rawText);

    state.history.push({ step: state.step, action: decision.action, target: decision.target });
    saveAgentState(state);

    if (decision.action === "done") {
      saveAgentState(null);
      const doneMsg = decision.say || "Social task complete.";
      if (resultsEl) {
        resultsEl.innerHTML = `<div class="answer-box"><div class="meta">🤖 Agent Completed (${state.step} steps)</div><div>${doneMsg}</div></div>`;
      }
      if (statusEl) statusEl.textContent = doneMsg;
      speak(doneMsg);
      return;
    }

    await sendToMacroDroid(decision.action, decision.target, decision.say || `Step ${state.step}`);

    if (decision.action !== "ui_read") {
      setTimeout(() => runAgentStep(screenObservation), 2200);
    }
  } catch (err) {
    saveAgentState(null);
    if (statusEl) statusEl.textContent = "Agent error: " + err.message;
  }
}

// ==========================================
// 11. Startup & Lifecycle Initialization
// ==========================================
window.addEventListener("load", async () => {
  if (window.pdfjsLib) {
    const host1 = "cd" + "njs.cloud" + "flare.com";
    fetch("https://" + host1 + "/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js")
      .then((r) => r.text())
      .then((code) => {
        const blob = new Blob([code], { type: "application/javascript" });
        pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
      })
      .catch(() => {
        pdfjsLib.GlobalWorkerOptions.workerSrc = "";
      });
  }
  renderHistory();

  try {
    const savedPages = await loadBooksFromDB();
    if (savedPages.length > 0) {
      textbookIndex = savedPages;
      savedPages.forEach((p) => loadedBooks.add(p.book));
      if (statusEl) {
        statusEl.textContent = `MVP Ready! Auto-loaded ${loadedBooks.size} book(s) (${savedPages.length} pages).`;
      }
    }
  } catch (err) {
    console.error("DB load error:", err);
  }

  refreshDashboardUI();
  initBlueDotFace();

  // Auto-start listening or read screen text passed from MacroDroid
  const params = new URLSearchParams(window.location.search);
  const screenText = params.get("screen");
  const directQuery = params.get("q");

    if (screenText) {
    const cleanScreen = decodeURIComponent(screenText).slice(0, 3500);
    const activeAgent = getAgentState();
    setTimeout(() => {
      if (activeAgent && activeAgent.active) {
        runAgentStep(cleanScreen);
      } else {
        if (queryInput) queryInput.value = `Explain what is on my screen:\n\n${cleanScreen}`;
        document.getElementById("searchBtn")?.click();
      }
    }, 700);
  } else if (directQuery) {
    setTimeout(() => {
      if (queryInput) queryInput.value = decodeURIComponent(directQuery);
      document.getElementById("searchBtn")?.click();
    }, 700);
  } else if (params.get("autolisten") === "1") {
    setTimeout(() => {
      document.getElementById("micBtn")?.click();
    }, 600);
  }
});

initBlueDotFace();
setTimeout(() => {
  initBlueDotFace();
  refreshDashboardUI();
}, 400);
/* =========================================================
   CROSS-DEVICE REMOTE & FILE BRIDGE (SUPABASE + MACRODROID)
   ========================================================= */
const SUPABASE_URL = 'https://sqcoqnftuyafjxkfwqpu.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_lFyvJ-I_wnN_IFPFKgd-lg_0tr4LUNo';
const mvpSupabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const OWNER_EMAIL = 'mukoseferdinand2@gmail.com';
const LOCAL_MACRODROID_HOOK = 'https://trigger.macrodroid.com/d27e465f-8c94-4ed2-8b74-edfabaf68a7a/MVP';

// Helper to verify you are logged in as Owner on this device
function isMvpOwner() {
  const savedEmail = (localStorage.getItem('mvp_owner_email') || localStorage.getItem('ownerEmail') || '').trim().toLowerCase();
  return savedEmail === OWNER_EMAIL;
}

// Set or get this device's unique name (e.g., 'Primary_Phone' vs 'Second_Phone')
function getThisDeviceName() {
  let name = localStorage.getItem('mvp_device_name');
  if (!name) {
    name = 'Device_' + Math.floor(1000 + Math.random() * 9000);
    localStorage.setItem('mvp_device_name', name);
  }
  return name;
}

function setThisDeviceName(newName) {
  localStorage.setItem('mvp_device_name', newName.trim());
  console.log('This device is now registered as:', newName.trim());
}

// 1. TARGET DEVICE LISTENER: Waits for commands or file requests sent to THIS phone
function startRemoteDeviceBridge() {
  if (!isMvpOwner()) return;
  const myDevice = getThisDeviceName();

  // Listen for incoming file listing or file copy requests
  mvpSupabase
    .channel('mvp-files-bridge')
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'mvp_file_transfers',
        filter: `target_device=eq.${myDevice}`
      },
      async (payload) => {
        const req = payload.new;
        if (req.owner_email !== OWNER_EMAIL) return;

        const hookUrl = `${LOCAL_MACRODROID_HOOK}?action=${encodeURIComponent(req.action)}&path=${encodeURIComponent(req.file_path)}&transfer_id=${encodeURIComponent(req.id)}`;
        fetch(hookUrl).catch(err => console.error('MacroDroid file trigger error:', err));
      }
    )
    .subscribe();

  // Listen for incoming remote device commands (flashlight, open_app, ui_read, etc.)
  mvpSupabase
    .channel('mvp-commands-bridge')
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'mvp_remote_commands',
        filter: `target_device=eq.${myDevice}`
      },
      async (payload) => {
        const cmd = payload.new;
        if (cmd.owner_email !== OWNER_EMAIL) return;

        const hookUrl = `${LOCAL_MACRODROID_HOOK}?cmd=${encodeURIComponent(cmd.command)}`;
        await fetch(hookUrl).catch(() => {});

        await mvpSupabase
          .from('mvp_remote_commands')
          .update({ status: 'executed' })
          .eq('id', cmd.id);
      }
    )
    .subscribe();
}

// 2. CONTROLLER FUNCTION: Request folder listing or copy a file from another device
async function requestRemoteFile(targetDevice, action, filePath) {
  if (!isMvpOwner()) {
    alert('Owner email verification required.');
    return;
  }

  const { data, error } = await mvpSupabase
    .from('mvp_file_transfers')
    .insert([{
      owner_email: OWNER_EMAIL,
      target_device: targetDevice,
      action: action,       // 'list_dir' or 'fetch_file'
      file_path: filePath   // e.g. '/storage/emulated/0/Download'
    }])
    .select()
    .single();

  if (error) {
    console.error('Remote file request failed:', error);
    alert('Error sending request: ' + error.message);
    return;
  }

  // Wait for the other phone to finish uploading
  const sub = mvpSupabase
    .channel(`transfer-${data.id}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'mvp_file_transfers',
        filter: `id=eq.${data.id}`
      },
      async (update) => {
        const row = update.new;
        if (row.status === 'ready') {
          if (row.action === 'list_dir') {
            alert(`Files on ${targetDevice} (${row.file_path}):\n\n${JSON.stringify(row.dir_listing, null, 2)}`);
          } else if (row.action === 'fetch_file' && row.storage_url) {
            const { data: signed } = await mvpSupabase.storage
              .from('mvp-device-files')
              .createSignedUrl(row.storage_url, 120);

            if (signed?.signedUrl) {
              window.open(signed.signedUrl, '_blank');
            }
          }
          mvpSupabase.removeChannel(sub);
        }
      }
    )
    .subscribe();
}

// Auto-start the bridge when the app finishes loading
window.addEventListener('load', startRemoteDeviceBridge);
/* =========================================================
   REMOTE FILE BROWSER UI WIRING
   ========================================================= */
function initRemoteFilesUI() {
  const modal = document.getElementById('remoteFilesModal');
  const myNameInput = document.getElementById('myDeviceNameInput');
  const targetInput = document.getElementById('targetDeviceInput');
  const pathInput = document.getElementById('remotePathInput');
  const statusEl = document.getElementById('remoteFilesStatus');
  const listEl = document.getElementById('remoteFilesList');

  if (!modal) return;

  document.getElementById('openRemoteFilesBtn')?.addEventListener('click', () => {
    myNameInput.value = getThisDeviceName();
    modal.style.display = 'block';
  });

  document.getElementById('closeRemoteFilesBtn')?.addEventListener('click', () => {
    modal.style.display = 'none';
  });

  document.getElementById('saveDeviceNameBtn')?.addEventListener('click', () => {
    if (!myNameInput.value.trim()) return;
    setThisDeviceName(myNameInput.value);
    statusEl.textContent = `Saved! Reloading bridge as "${myNameInput.value.trim()}"...`;
    startRemoteDeviceBridge();
  });

  // List Folder on Target Device
  document.getElementById('listRemoteDirBtn')?.addEventListener('click', async () => {
    const target = targetInput.value.trim();
    const folderPath = pathInput.value.trim();
    if (!target || !folderPath) return alert('Enter target device name and folder path.');

    statusEl.textContent = `Requesting folder list from ${target}...`;
    listEl.innerHTML = '';

    const { data, error } = await mvpSupabase
      .from('mvp_file_transfers')
      .insert([{ owner_email: OWNER_EMAIL, target_device: target, action: 'list_dir', file_path: folderPath }])
      .select()
      .single();

    if (error) return (statusEl.textContent = 'Error: ' + error.message);

    const sub = mvpSupabase
      .channel(`dir-${data.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'mvp_file_transfers', filter: `id=eq.${data.id}` }, (update) => {
        const row = update.new;
        if (row.status === 'ready') {
          statusEl.textContent = `Contents of ${row.file_path}:`;
          const raw = typeof row.dir_listing === 'string' ? row.dir_listing : JSON.stringify(row.dir_listing);
          const items = raw.replace(/[\[\]"]/g, '').split(',').map(s => s.trim()).filter(Boolean);

          listEl.innerHTML = items.map(item => `
            <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(255,255,255,0.06); padding:8px 10px; border-radius:8px; font-size:0.82rem;">
              <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:72%;">${item}</span>
              <button onclick="requestRemoteFile('${target}', 'fetch_file', '${folderPath.replace(/\/$/, '')}/${item}')" style="background:#00f0ff; color:#020610; border:none; border-radius:6px; padding:4px 8px; font-weight:700;">Copy</button>
            </div>
          `).join('');
          mvpSupabase.removeChannel(sub);
        }
      })
      .subscribe();
  });

  // Copy Direct File Path
  document.getElementById('copyRemoteFileBtn')?.addEventListener('click', () => {
    const target = targetInput.value.trim();
    const fullPath = pathInput.value.trim();
    if (!target || !fullPath) return alert('Enter target device name and full file path.');
    statusEl.textContent = `Copying ${fullPath} from ${target}...`;
    requestRemoteFile(target, 'fetch_file', fullPath);
  });
}

window.addEventListener('load', initRemoteFilesUI);
