const STUDIO_DB = "XCUZE_Studio";
const PROJECT_STORE = "projects";

const studioParams = new URLSearchParams(location.search);

let currentProjectId = studioParams.get("project");
let selectedVersionId = studioParams.get("version");
let currentProject = null;
let studioDB;

function openStudioDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(STUDIO_DB, 1);

    request.onupgradeneeded = () => {
      request.result.createObjectStore(PROJECT_STORE, { keyPath: "id" });
    };

    request.onsuccess = () => {
      studioDB = request.result;
      resolve();
    };

    request.onerror = () => reject(request.error);
  });
}

function getStudioProject(id) {
  return new Promise((resolve, reject) => {
    const tx = studioDB.transaction(PROJECT_STORE, "readonly");
    const request = tx.objectStore(PROJECT_STORE).get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function saveStudioProject(project) {
  return new Promise((resolve, reject) => {
    const tx = studioDB.transaction(PROJECT_STORE, "readwrite");
    tx.objectStore(PROJECT_STORE).put(project);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Save cancelled"));
  });
}

async function nextUntitledName() {
  return new Promise((resolve, reject) => {
    const tx = studioDB.transaction(PROJECT_STORE, "readonly");
    const request = tx.objectStore(PROJECT_STORE).getAll();

    request.onsuccess = () => {
      const names = new Set(request.result.map(p => p.name));
      let number = 1;

      while (names.has("Untitled " + number)) number++;

      resolve("Untitled " + number);
    };

    request.onerror = () => reject(request.error);
  });
}

/*
Call this when the Studio loads.

loadStudioSession() must restore your actual timeline,
tracks, volume, mute, solo and BPM from the session backup.
*/

async function initializeStudio() {
  await openStudioDB();

  if (currentProjectId) {
    currentProject = await getStudioProject(currentProjectId);

    if (!currentProject) {
      throw new Error("Project not found.");
    }

    const version = selectedVersionId
      ? currentProject.versions.find(v => v.id === selectedVersionId)
      : null;

    if (selectedVersionId && !version) {
      throw new Error("Version not found.");
    }

    currentProject.lastActivity = Date.now();
    await saveStudioProject(currentProject);

    return {
      project: currentProject,
      session: version ? version.session : currentProject.autosave
    };
  }

  currentProjectId = crypto.randomUUID();

  currentProject = {
    id: currentProjectId,
    name: await nextUntitledName(),
    genre: "Unspecified",
    image: null,
    createdAt: Date.now(),
    lastActivity: Date.now(),
    autosave: null,
    versions: []
  };

  // New projects stay in memory until the first manual save.
  return { project: currentProject, session: null };
}

/*
sessionBlob:
A complete restorable Studio backup including timeline,
track audio, BPM, volume, mute and solo settings.

renderedAudioBlob:
The actual mixed audio, preferably WAV.

Call this from the Save Version button after rendering.
*/

async function saveVersionFromStudio({
  sessionBlob,
  renderedAudioBlob,
  name,
  genre,
  image
}) {
  if (!currentProject) throw new Error("Studio is not initialized.");

  if (!(sessionBlob instanceof Blob)) {
    throw new Error("A complete Studio session backup is required.");
  }

  if (!(renderedAudioBlob instanceof Blob)) {
    throw new Error("Render the version audio before saving.");
  }

  const now = Date.now();

  const version = {
    id: crypto.randomUUID(),
    createdAt: now,
    session: sessionBlob,
    audio: renderedAudioBlob
  };

  const updated = {
    ...currentProject,
    name: name?.trim() || currentProject.name,
    genre: genre?.trim() || currentProject.genre,
    image: image instanceof Blob ? image : currentProject.image,
    lastActivity: now,
    autosave: sessionBlob,
    versions: [version, ...currentProject.versions]
  };

  await saveStudioProject(updated);
  currentProject = updated;

  const url = new URL(location.href);
  url.searchParams.delete("new");
  url.searchParams.delete("version");
  url.searchParams.set("project", currentProject.id);
  history.replaceState(null, "", url);

  selectedVersionId = null;

  return version;
}

/*
Autosave never creates a version.
Before the first manual save, the project remains hidden.
*/

let autosaveTimer;

function scheduleStudioAutosave(sessionBlob) {
  clearTimeout(autosaveTimer);

  autosaveTimer = setTimeout(async () => {
    if (!currentProject || !(sessionBlob instanceof Blob)) return;

    currentProject.autosave = sessionBlob;
    currentProject.lastActivity = Date.now();

    if (!currentProject.versions.length) return;

    try {
      await saveStudioProject(currentProject);
    } catch (error) {
      console.error("Autosave failed:", error);
    }
  }, 500);
}

/*
Call before navigating away using Close Project.
Autosave does not create a new version.
*/

async function closeStudioProject(sessionBlob) {
  clearTimeout(autosaveTimer);

  if (currentProject?.versions.length) {
    currentProject.autosave = sessionBlob;
    currentProject.lastActivity = Date.now();

    try {
      await saveStudioProject(currentProject);
    } catch (error) {
      alert("Could not save the latest progress. Please check storage.");
      throw error;
    }
  }

  location.href = "project.html";
}