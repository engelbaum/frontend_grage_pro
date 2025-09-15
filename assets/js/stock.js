// ===== Stock page logic =====
const API = "http://localhost:4000/api"; // assure-toi qu'il pointe bien vers ton backend
const API_ORIGIN = (() => { try { return new URL(API).origin; } catch { return "http://localhost:4000"; } })();

const carsTbody = qs("#cars-tbody");

// ----- Liste & rendu -----
async function loadCars() {
  const q = qs("#search")?.value.trim() || "";
  const status = qs("#status-filter")?.value || "";
  const p = new URLSearchParams(); if (q) p.set("q", q); if (status) p.set("status", status);

  let cars = [];
  try {
    cars = await api(`/cars?${p.toString()}`);
  } catch (err) {
    toast(err.message || "Impossible de charger le stock", false);
    return;
  }

  // Fallback filtrage client si l'API ignore ?q=
  if (q) {
    const s = q.toLowerCase();
    cars = cars.filter(c =>
      String(c.make||"").toLowerCase().includes(s) ||
      String(c.model||"").toLowerCase().includes(s) ||
      String(c.vin||"").toLowerCase().includes(s)
    );
  }
  if (status) cars = cars.filter(c => c.status === status);

  carsTbody.innerHTML = "";
  for (const c of cars) {
    const tr = el("tr");
    const photos = (c.photos || []).map(p => `<img class="thumb" src="${API_ORIGIN}${p}" alt="">`).join("");
    tr.innerHTML = `
      <td class="min-w-[140px]">${photos}</td>
      <td>${c.make || ""}</td>
      <td>${c.model || ""}</td>
      <td>${c.year ?? ""}</td>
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

// ----- Actions sur une ligne -----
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
      if (!confirm("Supprimer cette voiture ?")) return;
      await api(`/cars/${id}`, { method: "DELETE", auth: true });
      toast("Voiture supprimée");
      loadCars();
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

// ----- Formulaire -----
function fillCarForm(car) {
  const f = qs("#car-form");
  if (typeof window._setMakeModel === "function") {
    window._setMakeModel(car.make || "", car.model || "");
  } else {
    f.elements["make"].value = car.make || "";
    f.elements["model"].value = car.model || "";
  }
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
    if (id) await api(`/cars/${id}`, { method: "PUT", auth: true, body });
    else {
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

// ----- Upload -----
const dz = qs("#dropzone");
if (dz) {
  dz.addEventListener("click", () => qs("#car-photos").click());
  dz.addEventListener("dragover", e => { e.preventDefault(); dz.classList.add("ring-2","ring-sky-300"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("ring-2","ring-sky-300"));
  dz.addEventListener("drop", e => {
    e.preventDefault();
    dz.classList.remove("ring-2","ring-sky-300");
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

// ----- Recherche / Filtres / Rafraîchir -----
const reloadBtn = qs("#reload-cars");
reloadBtn?.addEventListener("click", (e) => { e.preventDefault(); loadCars(); toast("Liste mise à jour"); });

const searchInput  = qs("#search");
const statusFilter = qs("#status-filter");
const debouncedLoadCars = (() => { let t; return () => { clearTimeout(t); t = setTimeout(loadCars, 300); }; })();

searchInput?.addEventListener("input", debouncedLoadCars);
searchInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); loadCars(); } });
statusFilter?.addEventListener("change", loadCars);

// ----- Boot page Stock -----
document.addEventListener("DOMContentLoaded", () => {
  // init année footer déjà fait dans la page
  loadCars(); // charge la liste au démarrage
});
