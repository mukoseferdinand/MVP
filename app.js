window.addEventListener("load", async () => {
  if (window.pdfjsLib) {
    const host1 = "cd" + "njs.cloud" + "flare.com";
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://" + host1 + "/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }
  renderHistory();

  try {
    const savedPages = await loadBooksFromDB();
    if (savedPages.length > 0) {
      textbookIndex = savedPages;
      savedPages.forEach((p) => loadedBooks.add(p.book));
      statusEl.textContent = `MVP Ready! Auto-loaded ${loadedBooks.size} saved book(s) (${textbookIndex.length} pages).`;
    }
  } catch (err) {
    console.error("DB load error:", err);
  }
});

let textbookIndex = [];
let loadedBooks = new Set();

const statusEl = document.getElementById("status");
const resultsEl = document.getElementById("results");
const queryInput = document.getElementById("queryInput");
const apiKeyInput = document.getElementById("apiKeyInput");
const historyListEl = document.getElementById("historyList");

apiKeyInput.value = localStorage.getItem("gemini_api_key") || "";
apiKeyInput.addEventListener("change", () => {
  localStorage.setItem("gemini_api_key", apiKeyInput.value.trim());
});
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

// 1. Index multiple PDF textbooks locally
document.getElementById("pdfInput").addEventListener("change", async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  if (!window.pdfjsLib) {
    statusEl.textContent = "PDF engine is still loading. Check your internet connection and refresh.";
    return;
  }

  for (const file of files) {
    const bookName = file.name.replace(/\.pdf$/i, "");
    statusEl.textContent = `MVP is indexing ${bookName}... Please wait.`;

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const pageText = content.items.map((item) => item.str).join(" ").replace(/\s+/g, " ");

      if (pageText.length > 150) {
        textbookIndex.push({ book: bookName, page: pageNum, text: pageText });
      }
    }
    loadedBooks.add(bookName);
  }

    await saveBooksToDB(textbookIndex);
  statusEl.textContent = `MVP Ready! Indexed & saved ${loadedBooks.size} book(s) (${textbookIndex.length} pages).`;
  speak(`MVP is ready. Saved ${loadedBooks.size} textbooks to phone storage.`);
});

document.getElementById("clearBooksBtn").addEventListener("click", async () => {
  if (confirm("Remove saved textbooks from phone storage?")) {
    await clearBooksFromDB();
    textbookIndex = [];
    loadedBooks.clear();
    statusEl.textContent = "Saved textbooks cleared. Select PDFs to re-index.";
  }
});

// 2. Text-to-Speech
function speak(text) {
  window.speechSynthesis.cancel();
  const cleanText = text.replace(/[*#_]/g, "");
  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.rate = 1.0;
  window.speechSynthesis.speak(utterance);
}


document.getElementById("stopSpeakBtn").addEventListener("click", () => {
  window.speechSynthesis.cancel();
});

// 3. Study History Storage & Rendering
function getHistory() {
  return JSON.parse(localStorage.getItem("mvp_study_history") || "[]");
}

function saveToHistory(question, answer, sources) {
  const history = getHistory();
  history.unshift({
    id: Date.now(),
    timestamp: new Date().toLocaleString(),
    question,
    answer,
    sources: sources.map((s) => `${s.book} (p. ${s.page})`).join(", ")
  });
  localStorage.setItem("mvp_study_history", JSON.stringify(history));
  renderHistory();
}

function renderHistory() {
  const history = getHistory();
  if (history.length === 0) {
    historyListEl.innerHTML = `<p class="status">No saved study notes yet. Ask MVP a question above!</p>`;
    return;
  }

  historyListEl.innerHTML = "";
  history.forEach((item) => {
    const div = document.createElement("div");
    div.className = "history-item";
    div.innerHTML = `
      <div class="history-time">${item.timestamp} • Sources: ${item.sources}</div>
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

window.copyHistoryItem = (id) => {
  const item = getHistory().find((h) => h.id === id);
  if (item) {
    navigator.clipboard.writeText(`Q: ${item.question}\nSources: ${item.sources}\n\n${item.answer}`);
    statusEl.textContent = "Copied note to clipboard!";
  }
};

document.getElementById("exportBtn").addEventListener("click", () => {
  const history = getHistory();
  if (!history.length) {
    statusEl.textContent = "Nothing to download yet.";
    return;
  }
  const content = history
    .map((h) => `[${h.timestamp}]\nQUESTION: ${h.question}\nSOURCES: ${h.sources}\n\nANSWER:\n${h.answer}\n${"=".repeat(50)}`)
    .join("\n\n");

  const blob = new Blob([content], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "MVP_Biology_Study_Notes.txt";
  a.click();
});

document.getElementById("clearHistoryBtn").addEventListener("click", () => {
  if (confirm("Delete all saved study history?")) {
    localStorage.removeItem("mvp_study_history");
    renderHistory();
  }
});

// 4. Keyword extraction & retrieval
function extractKeywords(rawQuery) {
  const stopWords = new Set([
    "mvp", "compare", "contrast", "difference", "between", "what", "is", "are",
    "explain", "define", "tell", "me", "about", "from", "in", "both",
    "books", "textbooks", "search", "find", "the", "a", "an", "of", "and", "how", "why"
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
      if (fullPhrase && lower.includes(fullPhrase)) score += 12;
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
      const anchor = (fullPhrase && lower.includes(fullPhrase)) ? fullPhrase : keywords[0];
      const pos = Math.max(0, lower.indexOf(anchor) - 200);
      findings.push({
        book: p.book,
        page: p.page,
        excerpt: p.text.substring(pos, pos + 900).trim()
      });
    });
  });

  return findings;
}

// 5. Gemini AI Synthesis
async function synthesizeAnswer(question, findings) {
  const apiKey = apiKeyInput.value.trim();

    if (!apiKey) {
    return findings
      .map((f) => `• (${f.book}, p. ${f.page}): ${f.excerpt.slice(0, 320)}...`)
      .join("\n\n");
  }

  const contextText = findings
    .map((f) => `[Source: ${f.book}, Page ${f.page}]\n${f.excerpt}`)
    .join("\n\n---\n\n");

    const prompt = `You are MVP, a university Biology study assistant. Answer the student's question directly, clearly, and concisely using ONLY the provided textbook excerpts.
Rules:
- Do NOT quote or paste raw chunks of text; write a clean, direct, well-structured answer.
- Synthesize and compare what both textbooks say when relevant, citing the book name and page number naturally in brackets, e.g. (Advanced Biology, p. 45).
- Keep it easy to read and listen to aloud.

Student Question: ${question}

Textbook Excerpts:
${contextText}`;


    const host2 = "generativelanguage." + "google" + "apis.com";
    const apiEndpoint =
  "https://" + host2 + "/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + apiKey;

  const response = await fetch(apiEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });

  const data = await response.json();
  if (data.error) {
    throw new Error(data.error.message);
  }
  return data.candidates[0].content.parts[0].text;
}

// 6. Main search, compare, write, speak & save flow

// Android Device Control via MacroDroid Webhook
const MACRODROID_URL = "https://trigger.macrodroid.com/d27e465f-8c94-4ed2-8b74-edfabaf68a7a/MVP";

async function sendToMacroDroid(action, target, spokenReply) {
  statusEl.textContent = `Android Command: ${action} → ${target}`;
  speak(spokenReply);
  try {
    const url = `${MACRODROID_URL}?action=${encodeURIComponent(action)}&target=${encodeURIComponent(target)}`;
    await fetch(url);
    statusEl.textContent = `Executed: ${spokenReply}`;
  } catch (err) {
    statusEl.textContent = `MacroDroid error: Check internet connection (${err.message}).`;
  }
}

async function tryAndroidCommand(rawQuery) {
  const clean = rawQuery.toLowerCase().replace(/^mvp\s+/i, "").trim();

  // 1. Dynamic "Open [App Name]" command
  const openMatch = clean.match(/^(?:open|launch|start)\s+(.+)$/);
  if (openMatch) {
    const appName = openMatch[1].trim();
    await sendToMacroDroid("open_app", appName, `Opening ${appName}.`);
    return true;
  }

  // 2. System toggles (Flashlight, Wi-Fi, Bluetooth, Hotspot, Silent/Ring)
  const systemMap = [
    { phrases: ["turn on flashlight", "flashlight on", "torch on"], target: "flashlight_on", reply: "Turning on flashlight." },
    { phrases: ["turn off flashlight", "flashlight off", "torch off"], target: "flashlight_off", reply: "Turning off flashlight." },
    { phrases: ["turn on wifi", "wifi on", "enable wifi"], target: "wifi_on", reply: "Turning on Wi-Fi." },
    { phrases: ["turn off wifi", "wifi off", "disable wifi"], target: "wifi_off", reply: "Turning off Wi-Fi." },
    { phrases: ["turn on bluetooth", "bluetooth on"], target: "bluetooth_on", reply: "Turning on Bluetooth." },
    { phrases: ["turn off bluetooth", "bluetooth off"], target: "bluetooth_off", reply: "Turning off Bluetooth." },
    { phrases: ["turn on hotspot", "hotspot on"], target: "hotspot_on", reply: "Turning on hotspot." },
    { phrases: ["turn off hotspot", "hotspot off"], target: "hotspot_off", reply: "Turning off hotspot." },
    { phrases: ["mute phone", "silent mode", "put phone on silent"], target: "silent", reply: "Setting phone to silent." },
    { phrases: ["unmute phone", "ring mode", "sound on"], target: "ring", reply: "Setting phone to ring mode." }
  ];

  const sysMatch = systemMap.find((item) => item.phrases.some((p) => clean.includes(p)));
  if (sysMatch) {
    await sendToMacroDroid("system", sysMatch.target, sysMatch.reply);
    return true;
  }

  // 3. Alarm / Timer commands
  if (clean.includes("set alarm") || clean.includes("set a timer")) {
    await sendToMacroDroid("alarm", clean, "Opening clock to set your alarm.");
    return true;
  }

  return false;
}
  

async function handleQuery(rawQuery) {
  if (!rawQuery.trim()) return;
  queryInput.value = rawQuery;
if (await tryAndroidCommand(rawQuery)) return;
  if (loadedBooks.size === 0) {
    const msg = "Please select your Advanced Biology and Biological Science PDF files first.";
    statusEl.textContent = msg;
    speak(msg);
    return;
  }

  const keywords = extractKeywords(rawQuery);
  const cleanPhrase = keywords.join(" ");

  if (keywords.length === 0) {
    speak("Please ask a specific biology question.");
    return;
  }

  statusEl.textContent = "MVP is searching both textbooks and writing your answer...";
  resultsEl.innerHTML = "";

  const findings = getTopPassagesPerBook(keywords, cleanPhrase);

  if (findings.length === 0) {
    const msg = `No matching passages found for "${rawQuery}" in your loaded PDFs.`;
    resultsEl.innerHTML = `<div class="answer-box">${msg}</div>`;
    speak(msg);
    return;
  }

  try {
    const finalAnswer = await synthesizeAnswer(rawQuery, findings);

    // Write answer on screen
    const answerCard = document.createElement("div");
    answerCard.className = "answer-box";
    answerCard.innerHTML = `<div class="meta">🧠 MVP Written Comparison & Answer</div><div>${finalAnswer}</div>`;
    resultsEl.appendChild(answerCard);

    // Save automatically to Study History
    saveToHistory(rawQuery, finalAnswer, findings);

    // Read aloud
    speak(finalAnswer);
    statusEl.textContent = "Answer written, saved to history, and read aloud.";
  } catch (err) {
    statusEl.textContent = `AI Error: ${err.message}`;
  }
}

document.getElementById("searchBtn").addEventListener("click", () => {
  handleQuery(queryInput.value);
});

// 7. Voice Recognition
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = "";

  document.getElementById("micBtn").addEventListener("click", () => {
    window.speechSynthesis.cancel();
    finalTranscript = "";
    statusEl.textContent = "MVP is listening... Speak now.";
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
    statusEl.textContent = `Hearing: "${display}"`;
    queryInput.value = display;
  };

  recognition.onend = () => {
    const command = (finalTranscript || queryInput.value).trim();
    if (command) {
      statusEl.textContent = `You asked: "${command}"`;
      handleQuery(command);
    } else {
      statusEl.textContent = "No speech detected. Tap Ask MVP and speak closer to the mic.";
    }
  };

  recognition.onerror = (event) => {
    statusEl.textContent = `Mic error: ${event.error}. Check Chrome & Google app mic permissions.`;
  };
} else {

  statusEl.textContent = "Voice recognition requires Google Chrome.";
}
// Auto-start listening when summoned via Floating Bubble
window.addEventListener("load", () => {
  const params = new URLSearchParams(window.location.search);
  if (params.get("autolisten") === "1") {
    setTimeout(() => {
      document.getElementById("micBtn").click();
    }, 600);
  }
});
