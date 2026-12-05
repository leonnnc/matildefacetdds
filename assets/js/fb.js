/* ==========================================================================
   matildefacetdds.com — Firebase bridge (ES module)
   Loads the Firebase v10 modular SDK from the official CDN, initialises the
   app and exposes a small promise-based API on window.FB so the rest of the
   site (classic scripts) can use it without a build step.

   If the config is still the placeholder, the site stays fully functional in
   DEMO MODE: reads fall back to content.js and writes are not persisted.
   ========================================================================== */

const SDK = "https://www.gstatic.com/firebasejs/10.12.5";

const FB = {
  enabled: false,
  ready: false,
  error: null,
  app: null,
  db: null,
  auth: null,
  storage: null,
  doc: null, setDoc: null, getDoc: null,
  collection: null, addDoc: null, getDocs: null, updateDoc: null, deleteDoc: null,
  query: null, orderBy: null, limit: null, where: null, serverTimestamp: null, onSnapshot: null,
  /* Public, non-identifying schedule data only. */
  async listAvailability(date = "") {
    if (!this.enabled) return [];
    const constraints = [];
    /* One day at a time: the schedule stays small and accurate even after
       years of bookings. */
    if (date) constraints.push(this.where("date", "==", date));
    constraints.push(this.limit(200));
    const snap = await this.getDocs(this.query(this.collection(this.db, "availability"), ...constraints));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  },
  async setAvailability(id, data) {
    if (!this.enabled) throw new Error("Firebase is not configured.");
    await this.setDoc(this.doc(this.db, "availability", id), data, { merge: true });
  },
  async removeAvailability(id) {
    if (!this.enabled) throw new Error("Firebase is not configured.");
    await this.deleteDoc(this.doc(this.db, "availability", id));
  },

  /* ---- Appointment slot claims ---------------------------------------------
     Each date+time is ONE document, and its ID is built from the date and the
     time. Firestore guarantees document IDs are unique, so when two visitors
     try to take the same slot at the same moment only one write can win: the
     second one is rejected by the database itself (not by a JavaScript check).

     Lifecycle of a slot document:
       reserved  → temporary hold while the request is being stored
       occupied  → permanent block (stored request / staff confirmation)
       released  → hold abandoned; the slot can be claimed again
     A hold also carries `expiresAt`, so an abandoned one frees itself.
     `token` identifies the visitor that created the hold.                     */
  RESERVE_MS: 10 * 60 * 1000,                       /* hold duration: 10 min */
  HOLD_MS: 5 * 365 * 24 * 60 * 60 * 1000,           /* confirmed: 5 years   */
  FREE_STATUS: ["cancelled", "canceled", "rejected", "released", "free", "open"],

  slotId(date, time) {
    return (String(date || "") + "__" + String(time || "")).replace(/[^a-zA-Z0-9_-]/g, "_");
  },

  slotIsFree(data, now = Date.now()) {
    if (!data) return true;
    const status = String(data.status || "").toLowerCase();
    if (this.FREE_STATUS.indexOf(status) > -1) return true;
    if (status === "reserved" && Number(data.expiresAt || 0) < now) return true;
    return false;
  },

  async getSlot(date, time) {
    if (!this.enabled) return null;
    const snap = await this.getDoc(this.doc(this.db, "availability", this.slotId(date, time)));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  },

  /* Claims a slot. Resolves { ok:true, slotId, token } or { ok:false, conflict }.
     A visitor that already owns a live hold on this slot gets ok:true again,
     so retrying a failed submission never punishes the same person. */
  async reserveSlot(date, time, token) {
    const id = this.slotId(date, time);
    if (!this.enabled) return { ok: true, slotId: id, token: token || "" };

    const ref = this.doc(this.db, "availability", id);
    const now = Date.now();
    const snap = await this.getDoc(ref);
    const current = snap.exists() ? snap.data() : null;
    const mine = !!(current && token && current.token === token);
    const taken = !!(current && !this.slotIsFree(current, now));

    if (taken && !mine) return { ok: false, conflict: true };
    if (taken && mine) return { ok: true, slotId: id, token: current.token };

    const payload = {
      date: String(date),
      time: String(time),
      status: "reserved",
      expiresAt: now + this.RESERVE_MS,
      /* The holder's token: only the holder can extend or confirm a live hold.
         An expired or released hold switches owner, so a new visitor gets it. */
      token: token || (current && current.token) || "",
      updatedAt: this.serverTimestamp()
    };

    try {
      await this.setDoc(ref, payload);
    } catch (err) {
      /* Someone else wrote this slot between our read and our write. */
      const check = await this.getDoc(ref).catch(() => null);
      if (check && check.exists() && check.data().token !== token) {
        return { ok: false, conflict: true };
      }
      return { ok: false, conflict: false, error: err };
    }
    return { ok: true, slotId: id, token: payload.token };
  },

  /* Turns the temporary hold into a permanent block once the request is saved. */
  async holdSlot(date, time, token) {
    if (!this.enabled) return false;
    try {
      await this.setDoc(this.doc(this.db, "availability", this.slotId(date, time)), {
        date: String(date),
        time: String(time),
        status: "occupied",
        expiresAt: Date.now() + this.HOLD_MS,
        token: token || ""
      }, { merge: true });
      return true;
    } catch (err) {
      console.warn("[matildefacetdds.com] Slot could not be marked as occupied", err);
      return false;
    }
  },

  /* Live availability: other visitors' claims appear here instantly. */
  watchAvailability(date, cb) {
    if (!this.enabled || !this.onSnapshot) return () => {};
    try {
      const base = this.collection(this.db, "availability");
      const q = date
        ? this.query(base, this.where("date", "==", date), this.limit(200))
        : this.query(base, this.limit(200));
      return this.onSnapshot(
        q,
        snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
        err => console.warn("[matildefacetdds.com] Availability listener stopped", err)
      );
    } catch (e) {
      console.warn("[matildefacetdds.com] Availability listener failed", e);
      return () => {};
    }
  },
  signInWithEmailAndPassword: null, signOut: null, onAuthStateChanged: null,
  ref: null, uploadBytes: null, getDownloadURL: null, deleteObject: null,

  /* ---- Site content ---- */
  async getSiteConfig() {
    if (!this.enabled) return null;
    const snap = await this.getDoc(this.doc(this.db, "site", "config"));
    return snap.exists() ? snap.data() : null;
  },
  async saveSiteConfig(data) {
    if (!this.enabled) throw new Error("Firebase is not configured.");
    await this.setDoc(this.doc(this.db, "site", "config"), data, { merge: true });
    return true;
  },

  /* ---- Generic collection helpers ---- */
  async add(collectionName, data) {
    if (!this.enabled) throw new Error("Firebase is not configured.");
    return this.addDoc(this.collection(this.db, collectionName), {
      ...data,
      createdAt: this.serverTimestamp()
    });
  },
  async list(collectionName, orderField = "createdAt", dir = "desc", max = 500) {
    if (!this.enabled) throw new Error("Firebase is not configured.");
    const q = this.query(
      this.collection(this.db, collectionName),
      this.orderBy(orderField, dir),
      this.limit(max)
    );
    const snap = await this.getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  },
  async update(collectionName, id, data) {
    if (!this.enabled) throw new Error("Firebase is not configured.");
    await this.updateDoc(this.doc(this.db, collectionName, id), data);
    return true;
  },
  async remove(collectionName, id) {
    if (!this.enabled) throw new Error("Firebase is not configured.");
    await this.deleteDoc(this.doc(this.db, collectionName, id));
    return true;
  },

  /* ---- Auth ---- */
  async login(email, password) {
    if (!this.enabled) throw new Error("Firebase is not configured.");
    return this.signInWithEmailAndPassword(this.auth, email, password);
  },
  async logout() {
    if (!this.enabled) return;
    return this.signOut(this.auth);
  },
  onAuth(cb) {
    if (!this.enabled) { cb(null); return () => {}; }
    return this.onAuthStateChanged(this.auth, cb);
  },

  /* ---- Storage ---- */
  async uploadImage(file, folder = "site") {
    if (!this.enabled) throw new Error("Firebase is not configured.");
    const path = `${folder}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    const r = this.ref(this.storage, path);
    await this.uploadBytes(r, file);
    return await this.getDownloadURL(r);
  }
};

window.FB = FB;

(async function boot() {
  const cfg = window.FIREBASE_CONFIG || {};
  const isPlaceholder =
    !cfg.apiKey || String(cfg.apiKey).indexOf("PASTE") === 0 || String(cfg.apiKey).indexOf("PASTE_") > -1 ||
    String(cfg.projectId || "").indexOf("PASTE") > -1;

  if (isPlaceholder) {
    FB.enabled = false;
    FB.ready = true;
    console.info("[matildefacetdds.com] Firebase not configured — running in DEMO MODE.");
    dispatchReady();
    return;
  }

  try {
    const [{ initializeApp },
           fs, authMod, storageMod] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-firestore.js`),
      import(`${SDK}/firebase-auth.js`),
      import(`${SDK}/firebase-storage.js`)
    ]);

    FB.app = initializeApp(cfg);
    FB.db = fs.getFirestore(FB.app);
    FB.auth = authMod.getAuth(FB.app);
    FB.storage = storageMod.getStorage(FB.app);

    FB.doc = fs.doc; FB.setDoc = fs.setDoc; FB.getDoc = fs.getDoc;
    FB.collection = fs.collection; FB.addDoc = fs.addDoc; FB.getDocs = fs.getDocs;
    FB.updateDoc = fs.updateDoc; FB.deleteDoc = fs.deleteDoc;
    FB.query = fs.query; FB.orderBy = fs.orderBy; FB.limit = fs.limit;
    FB.where = fs.where; FB.serverTimestamp = fs.serverTimestamp; FB.onSnapshot = fs.onSnapshot;

    FB.signInWithEmailAndPassword = authMod.signInWithEmailAndPassword;
    FB.signOut = authMod.signOut;
    FB.onAuthStateChanged = authMod.onAuthStateChanged;

    FB.ref = storageMod.ref; FB.uploadBytes = storageMod.uploadBytes;
    FB.getDownloadURL = storageMod.getDownloadURL; FB.deleteObject = storageMod.deleteObject;

    FB.enabled = true;
    FB.ready = true;
    console.info("[matildefacetdds.com] Firebase connected →", cfg.projectId);
  } catch (err) {
    FB.enabled = false;
    FB.ready = true;
    FB.error = err;
    console.error("[matildefacetdds.com] Firebase failed to initialise:", err);
  }
  dispatchReady();
})();

function dispatchReady() {
  document.dispatchEvent(new CustomEvent("fb-ready", { detail: { enabled: FB.enabled } }));
}
