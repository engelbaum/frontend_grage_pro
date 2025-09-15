// ================== CONFIG / HELPERS ==================
const API = "http://localhost:4000/api";
const API_ORIGIN = (() => { try { return new URL(API).origin; } catch { return "http://localhost:4000"; } })();

const qs = (s) => document.querySelector(s);
const el = (t, c = "") => { const n = document.createElement(t); if (c) n.className = c; return n; };

const views = {
  stock: qs("#view-stock"),
  atelier: qs("#view-atelier"),
  ventes: qs("#view-ventes"),
  login: qs("#view-login")
};

const state = { token: localStorage.getItem("token") || null };

// --- Toast lisible / accessible ---
const toast = (msg, ok = true) => {
  const t = qs("#toast");
  if (!t) return alert(msg);
  t.classList.remove("hidden", "toast--ok", "toast--err");
  t.classList.add(ok ? "toast--ok" : "toast--err");
  const prefix = ok ? "✅ " : "⚠️ ";
  t.textContent = prefix + String(msg);
  clearTimeout(t._hideTimer);
  t._hideTimer = setTimeout(() => t.classList.add("hidden"), 3500);
};

// --- Auth state ---
function setAuth(tok) {
  state.token = tok;
  if (tok) localStorage.setItem("token", tok);
  else localStorage.removeItem("token");
  qs("#logout")?.classList.toggle("hidden", !tok);
}

function show(v) {
  Object.values(views).forEach(x => x.classList.add("hidden"));
  views[v]?.classList.remove("hidden");
}
// --- Auth state ---
function setAuth(tok) {
  state.token = tok;
  if (tok) localStorage.setItem("token", tok);
  else localStorage.removeItem("token");
  qs("#logout").classList.toggle("hidden", !tok);
}

function show(v) {
  Object.values(views).forEach(x => x.classList.add("hidden"));
  views[v]?.classList.remove("hidden");
}

// === Helpers nav pour onglet actif ===
const tabs = {
  stock: document.getElementById("tab-stock"),
  atelier: document.getElementById("tab-atelier"),
  ventes: document.getElementById("tab-ventes"),
  login: document.getElementById("tab-login"),
};

function markActiveTab(name){
  Object.values(tabs).forEach(b => b?.classList.remove("is-active"));
  tabs[name]?.classList.add("is-active");
}

// quand tu affiches une vue :
tabs.stock.onclick   = () => { show("stock"); loadCars(); markActiveTab("stock"); };
tabs.atelier.onclick = () => { show("atelier"); loadRepairs(); markActiveTab("atelier"); };
tabs.ventes.onclick  = () => { show("ventes"); loadSales(); markActiveTab("ventes"); };
tabs.login.onclick   = () => { show("login"); markActiveTab("login"); };

// --- Boot ---
(function () {
  document.getElementById("year").textContent = new Date().getFullYear();
  setAuth(state.token);
  show("stock");
  loadCars();
  markActiveTab("stock");   // ⬅️ au boot, on met Stock en actif
})();
document.getElementById('forgot-btn')?.addEventListener('click', async () => {
  const emailField = document.getElementById('email');
  const email = (emailField?.value || "").trim() || prompt("Entre ton email :") || "";
  if (!email) return;

  try {
    await api("/auth/forgot-code", { method: "POST", body: { email } });
    toast("Un code a été envoyé si l'email existe.");

    const code = prompt("Entre le code reçu par e-mail (6 chiffres) :");
    if (!code) return;
    const password = prompt("Nouveau mot de passe :");
    if (!password) return;

    await api("/auth/reset-code", { method: "POST", body: { email, code, password } });
    toast("Mot de passe changé. Tu peux te connecter.");

    // 🔐 Important : on se déconnecte côté client au cas où un ancien token traîne
    setAuth(null);
    show("login");
  } catch (err) {
    toast(err.message || "Réinitialisation impossible", false);
  }
});


// ================== API HELPER (amélioré) ==================
async function api(path, { method = "GET", body, auth = false, formData = null } = {}) {
  const headers = {};
  let fetchBody;

  if (formData) {
    fetchBody = formData; // laisser le navigateur gérer le multipart boundary
  } else {
    headers["Content-Type"] = "application/json";
    fetchBody = body ? JSON.stringify(body) : undefined;
  }
  if (auth && state.token) headers.Authorization = `Bearer ${state.token}`;

  let res;
  try {
    res = await fetch(`${API}${path}`, { method, headers, body: fetchBody });
  } catch (e) {
    const err = new Error("Impossible de contacter le serveur. Vérifie l’URL de l’API, le port et CORS.");
    err.cause = e;
    throw err;
  }

  const ct = res.headers.get("content-type") || "";

  if (res.ok) {
    if (ct.includes("application/pdf")) return await res.blob();
    if (ct.includes("application/json")) return await res.json();
    return await res.text();
  }

  // NOT OK -> construire une erreur parlante
  let message = `Erreur API ${res.status}`;
  let fieldErrors = {};
  try {
    const data = ct.includes("application/json") ? await res.json() : null;

    const topMsg = data?.error || data?.message || data?.msg;
    if (topMsg) message = topMsg;

    const details = Array.isArray(data?.details) ? data.details
                   : Array.isArray(data?.errors)  ? data.errors
                   : null;

    if (details?.length) {
      const msgs = [];
      for (const d of details) {
        const field = d.param || d.path || d.field || d.context?.key;  // nom du champ
        const msg   = d.msg  || d.message || d.reason || "Valeur invalide";
        if (field) {
          fieldErrors[field] = msg;
          msgs.push(`${field}: ${msg}`);
        } else {
          msgs.push(msg);
        }
      }
      if (msgs.length) {
        message = topMsg ? `${message} — ${msgs.slice(0,3).join(" • ")}` : msgs.join(" • ");
      }
    }
  } catch { /* garder message par défaut */ }

  const err = new Error(message);
  err.status = res.status;
  err.fieldErrors = fieldErrors;
  throw err;
}

// ================== NAV ==================
qs("#tab-stock")?.addEventListener("click", () => { show("stock"); loadCars(); });
qs("#tab-atelier")?.addEventListener("click", () => { show("atelier"); loadRepairs(); });
qs("#tab-ventes")?.addEventListener("click", () => { show("ventes"); loadSales(); });
qs("#tab-login")?.addEventListener("click", () => { show("login"); });
qs("#logout")?.addEventListener("click", () => { setAuth(null); toast("Déconnecté."); });

// ================== AUTH ==================
qs("#login-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const email = qs("#email").value.trim(), password = qs("#password").value;
    const { token } = await api("/auth/login", { method: "POST", body: { email, password } });
    setAuth(token); show("stock"); loadCars(); toast("Connecté");
  } catch (err) { toast(err.message, false); }
});

qs("#register-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const name = qs("#rname").value.trim(),
          email = qs("#remail").value.trim(),
          password = qs("#rpassword").value;
    const { token } = await api("/auth/register", { method: "POST", body: { name, email, password } });
    setAuth(token); show("stock"); loadCars(); toast("Compte créé");
  } catch (err) { toast(err.message, false); }
});

// ================== MARQUE / MODÈLE (listes dépendantes) ==================
(() => {
  const BRAND_MODELS = {
    "Abarth":["500","595","595C","695"],
    "Alfa Romeo":["Giulia","Giulietta","Stelvio","Tonale","MiTo"],
    "Aston Martin":["DB11","DBX","Vantage","DB12"],
    "Audi":["A1","A3","A4","A5","A6","A7","A8","Q2","Q3","Q5","Q7","Q8","e-tron","TT","RS3","RS6"],
    "Bentley":["Bentayga","Continental GT","Flying Spur"],
    "BMW":["1 Series","2 Series","3 Series","4 Series","5 Series","7 Series","8 Series","X1","X2","X3","X4","X5","X6","X7","i3","i4","iX","Z4"],
    "BYD":["Atto 3","Dolphin","Seal","Tang","Han"],
    "Citroën":["C1","C3","C3 Aircross","C4","C4 Cactus","C4 X","C5 Aircross","Berlingo"],
    "Cupra":["Born","Formentor","Ateca","Leon"],
    "Dacia":["Duster","Sandero","Sandero Stepway","Jogger","Logan","Spring"],
    "DS Automobiles":["DS3","DS4","DS7"],
    "Fiat":["500","500X","500e","Panda","Tipo","Punto"],
    "Ford":["Fiesta","Focus","Mondeo","Kuga","Puma","Mustang","Explorer"],
    "Honda":["Civic","Jazz","CR-V","HR-V","e:NY1"],
    "Hyundai":["i10","i20","i30","Kona","Tucson","Santa Fe","Ioniq 5","Ioniq 6"],
    "Jaguar":["XE","XF","F-Pace","E-Pace","I-Pace","F-Type"],
    "Jeep":["Renegade","Compass","Cherokee","Grand Cherokee","Wrangler","Avenger"],
    "Kia":["Picanto","Rio","Ceed","Sportage","Sorento","EV6","Niro"],
    "Lamborghini":["Huracán","Urus","Revuelto"],
    "Land Rover":["Defender","Discovery","Range Rover","Range Rover Sport","Range Rover Evoque","Velar"],
    "Lexus":["UX","NX","RX","ES","LS","LC"],
    "Maserati":["Ghibli","Levante","Grecale","MC20"],
    "Mazda":["2","3","CX-3","CX-30","CX-5","MX-5"],
    "Mercedes-Benz":["A-Class","B-Class","C-Class","E-Class","S-Class","GLA","GLB","GLC","GLE","GLS","CLA","CLS","EQB","EQE","EQS"],
    "MG":["ZS","HS","MG4","MG5","Marvel R"],
    "Mini":["3-door","5-door","Countryman","Clubman","Cabrio","Electric"],
    "Mitsubishi":["Space Star","ASX","Eclipse Cross","Outlander"],
    "Nissan":["Micra","Juke","Qashqai","X-Trail","Leaf","Ariya"],
    "Opel":["Adam","Corsa","Astra","Insignia","Mokka","Crossland","Grandland","Zafira"],
    "Peugeot":["108","208","2008","308","3008","408","508","5008","Rifter"],
    "Polestar":["2","3","4"],
    "Porsche":["911","718","Cayenne","Macan","Panamera","Taycan"],
    "Renault":["Twingo","Clio","Megane","Arkana","Austral","Captur","Kadjar","Scenic","Espace","Zoe"],
    "SEAT":["Mii","Ibiza","Arona","Ateca","Leon","Tarraco"],
    "Skoda":["Citigo","Fabia","Scala","Octavia","Superb","Kamiq","Karoq","Kodiaq","Enyaq"],
    "Smart":["ForTwo","ForFour","#1","#3"],
    "Subaru":["Impreza","XV","Outback","Forester"],
    "Suzuki":["Swift","Ignis","Vitara","S-Cross","Jimny"],
    "Tesla":["Model 3","Model Y","Model S","Model X"],
    "Toyota":["Aygo","Aygo X","Yaris","Yaris Cross","Corolla","C-HR","RAV4","bZ4X","Hilux"],
    "Volkswagen":["Up!","Polo","Golf","Passat","T-Roc","Tiguan","ID.3","ID.4","ID.5","Touran"],
    "Volvo":["EX30","XC40","C40","XC60","V60","S60","XC90"]
  };

  const makeSel  = document.getElementById('car-make');
  const modelSel = document.getElementById('car-model');

  if (!makeSel || !modelSel) return; // le formulaire n'est pas sur cette vue

  function initMakes() {
    const brands = Object.keys(BRAND_MODELS).sort((a,b)=>a.localeCompare(b,'fr'));
    makeSel.innerHTML =
      `<option value="" disabled selected>— Choisir une marque —</option>` +
      brands.map(b => `<option value="${b}">${b}</option>`).join("");
  }

  function updateModels() {
    const models = (BRAND_MODELS[makeSel.value] || []).slice().sort((a,b)=>a.localeCompare(b,'fr'));
    modelSel.innerHTML = models.length
      ? `<option value="" disabled selected>— Choisir un modèle —</option>` +
        models.map(m => `<option value="${m}">${m}</option>`).join("")
      : `<option value="" disabled selected>— Aucun modèle —</option>`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    initMakes();
    makeSel.addEventListener('change', updateModels);
  });

  // utilitaire pour le pré-remplissage (réutilisé par fillCarForm)
  window._setMakeModel = function setMakeModel(make, model) {
    if (!makeSel || !modelSel) return;
    makeSel.value = make || "";
    makeSel.dispatchEvent(new Event('change')); // recharge modèles
    if (model) modelSel.value = model;
  };
})();

// ================== STOCK ==================
const carsTbody = qs("#cars-tbody");

async function loadCars() {
  const q = qs("#search")?.value.trim() || "", status = qs("#status-filter")?.value || "";
  const p = new URLSearchParams(); if (q) p.set("q", q); if (status) p.set("status", status);
  const cars = await api(`/cars?${p.toString()}`);
  carsTbody.innerHTML = "";

  // Fallback filtrage client au cas où l’API ignore ?q=
  let list = cars;
  if (q) {
    const s = q.toLowerCase();
    list = list.filter(c =>
      String(c.make||"").toLowerCase().includes(s) ||
      String(c.model||"").toLowerCase().includes(s) ||
      String(c.vin||"").toLowerCase().includes(s)
    );
  }
  if (status) list = list.filter(c => c.status === status);

  for (const c of list) {
    const tr = el("tr");
    const photos = (c.photos || []).map(p => `<img class="thumb" src="${API_ORIGIN}${p}" alt="">`).join("");
    tr.innerHTML = `
      <td class="min-w-[140px]">${photos}</td>
      <td>${c.make || ""}</td><td>${c.model || ""}</td><td>${c.year ?? ""}</td>
      <td>${c.mileage?.toLocaleString?.() ?? ""}</td>
      <td>${c.price?.toLocaleString?.() ?? ""}</td>
      <td><span class="badge">${c.status}</span></td>
      <td class="whitespace-nowrap">
        <div class="flex gap-2">
          <button class="btn-ghost px-2" data-edit="${c._id}">✏️</button>
          <button class="btn-ghost px-2" data-delete="${c._id}">🗑️</button>
          <button class="btn-primary px-3 py-1.5" data-sell="${c._id}" ${c.status === "sold" ? "disabled" : ""}>Vendu</button>
        </div>
      </td>`;
    carsTbody.appendChild(tr);
  }
}

// Click handler (édite / supprime / vend)
carsTbody.addEventListener("click", async (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const { edit, delete: del, sell } = btn.dataset;
  const id = edit || del || sell;
  if (!id) return;

  try {
    if (edit) {
      const car = await api(`/cars/${id}`);
      fillCarForm(car);
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    } else if (del) {
      if (!state.token) return toast("Connecte-toi pour supprimer", false);
      if (confirm("Supprimer cette voiture ?")) {
        await api(`/cars/${id}`, { method: "DELETE", auth: true });
        toast("Voiture supprimée");
        loadCars();
      }
    } else if (sell) {
      if (!state.token) return toast("Connecte-toi pour vendre", false);
      const customerName = prompt("Nom du client ?"); if (!customerName) return;
      const customerPhone = prompt("Téléphone (optionnel) ?") || "";
      const price = Number(prompt("Prix de vente (€) ?") || "");
      if (!price) return toast("Prix invalide", false);
      const { invoiceUrl } = await api(`/sales`, {
        method: "POST", auth: true,
        body: { carId: id, customerName, customerPhone, price }
      });
      toast("Vente enregistrée");
      window.open(invoiceUrl, "_blank");
      loadCars();
    }
  } catch (err) {
    toast(err.message, false);
  }
});

function fillCarForm(car) {
  const f = qs("#car-form");

  // Marque / Modèle via selects dépendants
  if (typeof window._setMakeModel === "function") {
    window._setMakeModel(car.make || "", car.model || "");
  } else {
    // fallback
    f.elements["make"].value = car.make || "";
    f.elements["model"].value = car.model || "";
  }

  // Date d'année → reconstruite en YYYY-01-01 pour l'input[type=date]
  f.elements["year"].value = car.year ? `${car.year}-01-01` : "";

  f.elements["mileage"].value = car.mileage || "";
  f.elements["price"].value = car.price || "";
  f.elements["vin"].value = car.vin || "";
  f.elements["notes"].value = car.notes || "";
  f.elements["status"].value = car.status || "available";
  f.elements["id"].value = car._id || "";
  qs("#previews").innerHTML = (car.photos || [])
    .map(p => `<img class="thumb" src="${API_ORIGIN}${p}" alt="">`)
    .join("");
  qs("#car-photos").value = "";
}

qs("#car-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.token) return toast("Connecte-toi pour modifier", false);

  const f = e.target;

  // validations locales mileage/price
  const mileage = Number(f.elements["mileage"].value);
  const price   = Number(f.elements["price"].value);

  if (!Number.isFinite(mileage) || mileage < 0) {
    f.elements["mileage"].setCustomValidity("Le kilométrage doit être un nombre positif.");
    f.reportValidity(); return;
  } else f.elements["mileage"].setCustomValidity("");

  if (!Number.isFinite(price) || price < 0) {
    f.elements["price"].setCustomValidity("Le prix doit être un nombre positif.");
    f.reportValidity(); return;
  } else f.elements["price"].setCustomValidity("");

  const body = {
    make: f.elements["make"].value.trim(),
    model: f.elements["model"].value.trim(),
    year: f.elements["year"].value ? new Date(f.elements["year"].value).getFullYear() : null,
    mileage,
    price,
    vin: f.elements["vin"].value.trim(),
    notes: f.elements["notes"].value.trim(),
    status: f.elements["status"].value
  };

  let id = f.elements["id"].value;
  try {
    if (id) {
      await api(`/cars/${id}`, { method: "PUT", auth: true, body });
    } else {
      const created = await api(`/cars`, { method: "POST", auth: true, body });
      id = created._id; f.elements["id"].value = id;
    }

    const files = qs("#car-photos").files;
    if (files && files.length && id) {
      const fd = new FormData();
      for (const file of files) fd.append("photos", file, file.name);
      await api(`/cars/${id}/photos`, { method: "POST", auth: true, formData: fd });
    }

    toast("Enregistré");
    f.reset(); qs("#previews").innerHTML = ""; loadCars();
  } catch (err) {
    // Affiche 422 par champ si dispo
    if (err.status === 422 && err.fieldErrors) {
      for (const [name, msg] of Object.entries(err.fieldErrors)) {
        const input = f.elements[name];
        if (input?.setCustomValidity) input.setCustomValidity(msg || "Valeur invalide");
      }
      f.reportValidity();
    }
    toast(err.message, false);
  }
});

qs("#reset-car")?.addEventListener("click", () => { qs("#car-form").reset(); qs("#previews").innerHTML = ""; });

// --- Upload drag & drop ---
const dz = qs("#dropzone");
if (dz) {
  dz.addEventListener("click", () => qs("#car-photos").click());
  dz.addEventListener("dragover", e => { e.preventDefault(); dz.classList.add("ring-2", "ring-sky-300"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("ring-2", "ring-sky-300"));
  dz.addEventListener("drop", e => {
    e.preventDefault();
    dz.classList.remove("ring-2", "ring-sky-300");
    const input = qs("#car-photos");
    input.files = e.dataTransfer.files;
    renderPreviews();
  });
}
qs("#car-photos")?.addEventListener("change", renderPreviews);

function renderPreviews() {
  const input = qs("#car-photos"), box = qs("#previews");
  if (!input || !box) return;
  box.innerHTML = "";
  [...input.files].forEach(f => {
    const img = el("img", "thumb"); img.alt = f.name; box.appendChild(img);
    const rd = new FileReader(); rd.onload = e => img.src = e.target.result; rd.readAsDataURL(f);
  });
}

// --- Recherche / Filtres / Rafraîchir ---
const reloadBtn = qs("#reload-cars");
reloadBtn?.addEventListener("click", (e) => {
  e.preventDefault();
  loadCars();
  toast("Liste mise à jour");
});

const searchInput   = qs("#search");
const statusFilter  = qs("#status-filter");
const debouncedLoadCars = (() => { let t; return () => { clearTimeout(t); t = setTimeout(loadCars, 300); }; })();

searchInput?.addEventListener("input", debouncedLoadCars);
searchInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); loadCars(); } });
statusFilter?.addEventListener("change", loadCars);

// ================== ATELIER ==================
const repairsTbody = qs("#repairs-tbody");

async function loadRepairs() {
  if (!state.token) { toast("Connecte-toi pour voir l'atelier", false); return show("login"); }
  const status = qs("#repair-filter")?.value || "";
  const p = new URLSearchParams(); if (status) p.set("status", status);
  const items = await api(`/repairs?${p.toString()}`, { auth: true });
  repairsTbody.innerHTML = "";
  for (const r of items) {
    const v = r.vehicle || {};
    const tr = el("tr");
    tr.innerHTML = `
      <td>${r.customerName}</td>
      <td>${r.phone ?? ""}</td>
      <td>${[v.make, v.model, v.plate].filter(Boolean).join(" ")}</td>
      <td>
        <div><span class="font-medium">Demande:</span> ${r.description || ""}</div>
        <div><span class="font-medium">Travaux:</span> ${r.workDone || ""}</div>
      </td>
      <td><span class="badge">${r.status}</span></td>
      <td>${Number(r.costEstimate || 0).toLocaleString()}</td>
      <td><button class="btn-ghost px-2" data-edit="${r._id}">✏️</button></td>`;
    repairsTbody.appendChild(tr);
  }
}
qs("#repair-filter")?.addEventListener("change", loadRepairs);

repairsTbody?.addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const id = btn.dataset.edit;
  if (!id) return;
  // TODO: ouvrir un panneau d’édition si besoin
});

qs("#repair-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.token) return toast("Connecte-toi", false);

  const f = e.target;
  const body = {
    customerName: f.elements["customerName"].value.trim(),
    phone: f.elements["phone"].value.trim(),
    vehicle: {
      make: f.elements["vehicle.make"].value.trim(),
      model: f.elements["vehicle.model"].value.trim(),
      plate: f.elements["vehicle.plate"].value.trim(),
      mileageIn: Number(f.elements["vehicle.mileageIn"].value || 0)
    },
    description: f.elements["description"].value.trim(),
    workDone: f.elements["workDone"].value.trim(),
    costEstimate: Number(f.elements["costEstimate"].value || 0),
    status: f.elements["status"].value
  };
  const id = f.elements["id"].value;

  try {
    if (id) await api(`/repairs/${id}`, { method: "PATCH", auth: true, body });
    else await api(`/repairs`, { method: "POST", auth: true, body });
    toast("O.R. enregistré"); f.reset(); loadRepairs();
  } catch (err) {
    toast(err.message, false);
  }
});

// ================== VENTES ==================
const salesTbody = qs("#sales-tbody");

async function loadSales() {
  if (!state.token) { toast("Connecte-toi pour voir les ventes", false); return show("login"); }
  const sales = await api("/sales", { auth: true });
  salesTbody.innerHTML = "";
  for (const s of sales) {
    const c = s.car || {};
    const tr = el("tr");
    tr.innerHTML = `
      <td>${new Date(s.date).toLocaleDateString()}</td>
      <td>${s.customerName}</td>
      <td>${s.customerPhone || ""}</td>
      <td>${[c.make, c.model, c.year].filter(Boolean).join(" ")}</td>
      <td>${(s.price || 0).toLocaleString()}</td>
      <td>
        <button class="btn-ghost underline" data-invoice="${s._id}">
          Ouvrir
        </button>
      </td>`;
    salesTbody.appendChild(tr);
  }
}

salesTbody?.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-invoice]");
  if (!btn) return;
  const saleId = btn.dataset.invoice;
  if (!state.token) {
    toast("Connecte-toi pour ouvrir la facture", false);
    show("login");
    return;
  }
  try {
    const pdfBlob = await api(`/sales/${saleId}/invoice.pdf`, { auth: true });
    const url = URL.createObjectURL(pdfBlob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    if (err.status === 401) {
      toast("Session expirée — reconnecte-toi", false);
      show("login");
    } else {
      toast(err.message || "Impossible d’ouvrir la facture", false);
    }
  }
});

// ================== BOOT ==================
(function () {
  const y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();
  setAuth(state.token);
  show("stock");
  loadCars();
})();
