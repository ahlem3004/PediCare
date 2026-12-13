/* ==========================================================================
   PediCare — api-boot.js
   Séquence de démarrage (chargé en dernier) :

     1. on masque le contenu statique le temps de charger les données ;
     2. on vérifie que le backend répond (sinon message explicite) ;
     3. on restaure la session serveur et on hydrate les dépôts ;
     4. on rejoue les initialisations de page (`DOMContentLoaded`).

   L'interface reste écrite pour des services synchrones : elle n'est montrée
   qu'une fois les données réelles en place, ce qui évite tout écran vide ou
   tout « succès » mensonger.
   ========================================================================== */
(() => {
  const bridge = PC.apiBridge;
  const SKIP_SCRIPTS = /api-(boot|hydration|commands)\.js/;

  /** Ré-exécute les gestionnaires DOMContentLoaded des vues, après hydratation. */
  function replayPageInit() {
    const handlers = [...(window.__pedicareReadyHandlers || [])];
    handlers.forEach((handler) => {
      try {
        handler.call(document, new Event("DOMContentLoaded"));
      } catch (error) {
        console.error("[PediCare] initialisation de page", error);
      }
    });
  }

  function showBootError(message) {
    bridge.warnOffline();
    const targets = ["appRoot", "bookingRoot", "authRoot", "doctorDirectory", "doctorsGrid"];
    targets.forEach((id) => {
      const node = document.getElementById(id);
      if (node && !node.innerHTML.trim()) {
        node.innerHTML = `<div class="panel" style="padding:32px;text-align:center">
          <h3 style="margin-bottom:8px">Données indisponibles</h3>
          <p style="color:var(--muted)">${message}</p>
          <p style="margin-top:16px"><button class="btn btn-primary" onclick="location.reload()">Réessayer</button></p>
        </div>`;
      }
    });
  }

  async function boot() {
    document.documentElement.classList.add("is-loading-data");

    const online = await bridge.probe();
    if (!online) {
      document.documentElement.classList.remove("is-loading-data");
      showBootError("Le serveur PediCare ne répond pas. Démarrez le backend puis rechargez la page.");
      return;
    }

    try {
      await bridge.hydrate();
    } catch (error) {
      console.error("[PediCare] hydratation", error);
      document.documentElement.classList.remove("is-loading-data");
      showBootError(`Le chargement des données a échoué : ${error.message}`);
      return;
    }

    bridge.setReady(true);
    document.documentElement.classList.remove("is-loading-data");
    document.documentElement.classList.add("data-ready");
    replayPageInit();
    PC.icons();
  }

  // Intercepte les init de page tant que l'hydratation n'est pas terminée.
  const nativeAdd = document.addEventListener.bind(document);
  document.addEventListener = function patchedAddEventListener(type, listener, options) {
    if (type === "DOMContentLoaded" && !bridge.state.ready) {
      (window.__pedicareReadyHandlers = window.__pedicareReadyHandlers || []).push(listener);
      return;
    }
    return nativeAdd(type, listener, options);
  };

  if (document.readyState === "loading") {
    nativeAdd("DOMContentLoaded", () => { boot(); }, { once: true });
  } else {
    boot();
  }

  // Expose un utilitaire de diagnostic (console navigateur).
  window.PC_DIAGNOSTIC = () => ({
    api: { online: bridge.state.online, ready: bridge.state.ready, error: bridge.state.error },
    session: bridge.state.user ? { id: bridge.state.user.id, role: bridge.state.user.role } : null,
    collections: {
      users: PC.db.repos.users.count(),
      children: PC.db.repos.children.count(),
      appointments: PC.db.repos.appointments.count(),
      slots: PC.db.repos.slots.count(),
      notifications: PC.db.repos.notifications.count()
    }
  });
})();
