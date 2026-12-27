import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

(() => {
  const cfg = window.ICVS_FIREBASE;
  const dbUrl = cfg?.databaseURL;
  const toastEl = document.getElementById("admToast");
  const loginScreen = document.getElementById("loginScreen");
  const adminApp = document.getElementById("adminApp");
  const formLogin = document.getElementById("formLogin");
  const loginError = document.getElementById("loginError");
  const btnLogout = document.getElementById("btnLogout");
  const adminUserLabel = document.getElementById("adminUserLabel");

  const toast = (msg) => {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => toastEl.classList.remove("show"), 2400);
  };

  const escapeHtml = (str = "") =>
    String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  if (!cfg?.apiKey || !dbUrl) {
    if (loginError) loginError.textContent = "Falta configuración en firebase-config.js.";
    return;
  }

  const app = initializeApp(cfg);
  const auth = getAuth(app);

  // Cambio de pestañas
  const activatePanel = (panelName) => {
    document.querySelectorAll(".adm-tab").forEach((t) => {
      t.classList.toggle("is-active", t.dataset.panel === panelName);
    });
    document.querySelectorAll(".adm-panel").forEach((p) => {
      p.classList.toggle("is-active", p.id === `panel-${panelName}`);
    });
  };

  document.querySelectorAll(".adm-tab").forEach((tab) => {
    tab.addEventListener("click", () => activatePanel(tab.dataset.panel));
  });

  const api = async (path, method = "GET", body = null) => {
    const user = auth.currentUser;
    if (!user) throw new Error("No autenticado");
    const token = await user.getIdToken();
    const url = `${dbUrl}/${path}.json?auth=${encodeURIComponent(token)}`;
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const state = {
    transmisiones: {},
    anuncios: {},
    ensenanzas: {},
    filtroAdmin: "todos"
  };

  const controllers = {};

  const renderAdminCenter = () => {
    const lista = document.getElementById("listaAdministrar");
    const stats = document.getElementById("adminStats");
    if (!lista) return;

    const all = [
      ...Object.entries(state.transmisiones).map(([id, v]) => ({
        section: "transmisiones",
        label: "Transmisión",
        id,
        v
      })),
      ...Object.entries(state.anuncios).map(([id, v]) => ({
        section: "anuncios",
        label: "Anuncio",
        id,
        v
      })),
      ...Object.entries(state.ensenanzas).map(([id, v]) => ({
        section: "ensenanzas",
        label: "Enseñanza",
        id,
        v
      }))
    ];

    if (stats) {
      stats.textContent = `Transmisiones: ${Object.keys(state.transmisiones).length} · Anuncios: ${Object.keys(state.anuncios).length} · Enseñanzas: ${Object.keys(state.ensenanzas).length}`;
    }

    const filtered =
      state.filtroAdmin === "todos"
        ? all
        : all.filter((row) => row.section === state.filtroAdmin);

    lista.innerHTML = filtered.length
      ? filtered
          .map(({ section, label, id, v }) => {
            const extra =
              section === "transmisiones"
                ? `${v.plataforma || "facebook"}${v.enVivo ? " · EN VIVO" : ""}`
                : section === "anuncios"
                ? `${v.etiqueta || "Anuncio"} · ${v.tipoEnlace === "whatsapp" ? "WhatsApp" : "Enlace"}`
                : v.etiqueta || "YouTube";

            const liveBtn =
              section === "transmisiones"
                ? `<button class="btn-live ${v.enVivo ? "is-live" : ""}" data-toggle-live="${id}" type="button">${v.enVivo ? "Quitar VIVO" : "Poner VIVO"}</button>`
                : "";

            return `
              <div class="item">
                <div>
                  <strong><span class="tag-sec">${label}</span>${escapeHtml(v.titulo || "(Sin título)")}</strong>
                  <small>${escapeHtml(extra)}</small>
                </div>
                <div class="actions">
                  ${liveBtn}
                  <button class="btn-edit" data-admin-edit="${section}:${id}" type="button">Editar</button>
                  <button class="btn-del" data-admin-del="${section}:${id}" type="button">Borrar</button>
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="item"><small>No hay registros en este filtro.</small></div>`;
  };

  const setupCrud = ({ path, formId, titleId, defaultTitle, editTitle, listId, mapPayload, renderSubtitle }) => {
    const form = document.getElementById(formId);
    const titleEl = document.getElementById(titleId);
    const list = document.getElementById(listId);
    if (!form || !list) return;

    const setFormMode = (isEdit) => {
      if (titleEl) titleEl.textContent = isEdit ? editTitle : defaultTitle;
    };

    const renderList = () => {
      const cache = state[path] || {};
      const entries = Object.entries(cache);
      list.innerHTML = entries.length
        ? entries
            .map(
              ([id, v]) => `
              <div class="item">
                <div>
                  <strong>${escapeHtml(v.titulo || "(Sin título)")}</strong>
                  <small>${escapeHtml(renderSubtitle(v))}</small>
                </div>
                <div class="actions">
                  <button class="btn-edit" data-edit="${id}" type="button">Editar</button>
                  <button class="btn-del" data-del="${id}" type="button">Borrar</button>
                </div>
              </div>`
            )
            .join("")
        : `<div class="item"><small>Sin registros todavía.</small></div>`;
    };

    const loadRecordIntoForm = (id) => {
      const v = state[path]?.[id];
      if (!v) return;
      form.reset();
      form.elements.id.value = id;
      Object.keys(v).forEach((k) => {
        const el = form.elements[k];
        if (!el) return;
        if (el.type === "checkbox") el.checked = Boolean(v[k]);
        else el.value = Array.isArray(v[k]) ? v[k].join(", ") : v[k];
      });
      setFormMode(true);
      activatePanel(path);
      form.scrollIntoView({ behavior: "smooth" });
    };

    const refresh = async () => {
      if (!auth.currentUser) return;
      try {
        state[path] = (await api(path)) || {};
      } catch {
        state[path] = state[path] || {};
      }
      renderList();
      renderAdminCenter();
    };

    form.addEventListener("reset", () => {
      form.elements.id.value = "";
      setFormMode(false);
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const fd = new FormData(form);
        const id = fd.get("id");
        const payload = mapPayload(fd);
        if (id) await api(`${path}/${id}`, "PUT", payload);
        else await api(path, "POST", payload);
        form.reset();
        setFormMode(false);
        toast("Guardado en Realtime Database");
        await refresh();
      } catch {
        toast("Error al guardar. Verifica sesión y reglas.");
      }
    });

    list.addEventListener("click", async (e) => {
      const editId = e.target.dataset.edit;
      const delId = e.target.dataset.del;
      if (editId) loadRecordIntoForm(editId);
      if (delId) {
        try {
          await api(`${path}/${delId}`, "DELETE");
          toast("Eliminado");
          await refresh();
        } catch {
          toast("No se pudo eliminar");
        }
      }
    });

    controllers[path] = { refresh, loadRecordIntoForm };
  };

  setupCrud({
    path: "transmisiones",
    formId: "formTransmision",
    titleId: "tituloFormTransmision",
    defaultTitle: "Nueva transmisión",
    editTitle: "Editando transmisión",
    listId: "listaTransmisiones",
    renderSubtitle: (v) => `${v.plataforma || "facebook"}${v.enVivo ? " · EN VIVO" : ""}`,
    mapPayload: (fd) => ({
      plataforma: fd.get("plataforma"),
      etiqueta: String(fd.get("etiqueta") || "").trim(),
      titulo: String(fd.get("titulo") || "").trim(),
      miniatura: String(fd.get("miniatura") || "").trim() || "circ.jpg",
      url: String(fd.get("url") || "").trim(),
      enVivo: fd.get("enVivo") === "on"
    })
  });

  setupCrud({
    path: "anuncios",
    formId: "formAnuncio",
    titleId: "tituloFormAnuncio",
    defaultTitle: "Nuevo anuncio",
    editTitle: "Editando anuncio",
    listId: "listaAnuncios",
    renderSubtitle: (v) => `${v.etiqueta || "Anuncio"} · ${v.tipoEnlace === "whatsapp" ? "WhatsApp" : "Enlace"}`,
    mapPayload: (fd) => ({
      etiqueta: String(fd.get("etiqueta") || "").trim(),
      titulo: String(fd.get("titulo") || "").trim(),
      descripcion: String(fd.get("descripcion") || "").trim(),
      imagenes: String(fd.get("imagenes") || "").split(",").map((s) => s.trim()).filter(Boolean),
      tipoEnlace: fd.get("tipoEnlace"),
      mensajeWhatsapp: String(fd.get("mensajeWhatsapp") || "").trim(),
      enlace: String(fd.get("enlace") || "").trim(),
      textoEnlace: String(fd.get("textoEnlace") || "").trim()
    })
  });

  setupCrud({
    path: "ensenanzas",
    formId: "formEnsenanza",
    titleId: "tituloFormEnsenanza",
    defaultTitle: "Nueva enseñanza",
    editTitle: "Editando enseñanza",
    listId: "listaEnsenanzas",
    renderSubtitle: (v) => v.etiqueta || "YouTube",
    mapPayload: (fd) => ({
      etiqueta: String(fd.get("etiqueta") || "").trim(),
      titulo: String(fd.get("titulo") || "").trim(),
      descripcion: String(fd.get("descripcion") || "").trim(),
      youtubeUrl: String(fd.get("youtubeUrl") || "").trim()
    })
  });

  // Filtros y acciones del Centro de administración
  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filtroAdmin = btn.dataset.filter;
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderAdminCenter();
    });
  });

  document.getElementById("btnRefrescarTodo")?.addEventListener("click", async () => {
    await Promise.all(Object.values(controllers).map((c) => c.refresh()));
    toast("Datos actualizados");
  });

  document.getElementById("listaAdministrar")?.addEventListener("click", async (e) => {
    const liveId = e.target.dataset.toggleLive;
    if (liveId && state.transmisiones[liveId]) {
      const current = state.transmisiones[liveId];
      await api(`transmisiones/${liveId}`, "PUT", { ...current, enVivo: !current.enVivo });
      toast(!current.enVivo ? "Marcada EN VIVO" : "EN VIVO desactivado");
      await controllers.transmisiones.refresh();
      return;
    }

    const editKey = e.target.dataset.adminEdit;
    if (editKey) {
      const [section, id] = editKey.split(":");
      controllers[section]?.loadRecordIntoForm(id);
      return;
    }

    const delKey = e.target.dataset.adminDel;
    if (delKey) {
      const [section, id] = delKey.split(":");
      await api(`${section}/${id}`, "DELETE");
      toast("Eliminado");
      await controllers[section]?.refresh();
    }
  });

  // Login y cierre de sesión
  formLogin?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (loginError) loginError.textContent = "";
    const fd = new FormData(formLogin);
    const email = String(fd.get("email") || "").trim();
    const password = String(fd.get("password") || "");
    try {
      await signInWithEmailAndPassword(auth, email, password);
      formLogin.reset();
    } catch {
      if (loginError) loginError.textContent = "Correo o contraseña incorrectos.";
    }
  });

  btnLogout?.addEventListener("click", async () => {
    await signOut(auth);
    toast("Sesión cerrada");
  });

  onAuthStateChanged(auth, async (user) => {
    if (user) {
      loginScreen.style.display = "none";
      adminApp.style.display = "block";
      btnLogout.style.display = "inline-flex";
      if (adminUserLabel) adminUserLabel.textContent = user.email || "Sesión activa";
      await Promise.all(Object.values(controllers).map((c) => c.refresh()));
    } else {
      state.transmisiones = {};
      state.anuncios = {};
      state.ensenanzas = {};
      loginScreen.style.display = "block";
      adminApp.style.display = "none";
      btnLogout.style.display = "none";
      if (adminUserLabel) adminUserLabel.textContent = "Panel móvil · Iglesia Visión Salvadora";
    }
  });
})();