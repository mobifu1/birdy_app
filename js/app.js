/**
 * Birdy Hauptanwendung (iPhone Outdoor PWA)
 * Verbindet Spaziergangs-Verwaltung, Spracheingabe, GPS-Ortung, Karte & Export/Import.
 */
(function () {
  'use strict';

  const isIOS =
    /iP(hone|ad|od)/.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalonePWA =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  const state = {
    walks: [],
    currentWalk: null,
    activeTab: 'entries', // 'entries' | 'species' | 'map'
    lastConfirm: null, // { entryId, isAmbiguous, candidates, timerId }
    mapInstance: null,
    recognizer: null,
    theme: localStorage.getItem('birdy_theme') || 'day'
  };

  // DOM-Referenzen
  const el = {
    homeScreen: document.getElementById('homeScreen'),
    walkScreen: document.getElementById('walkScreen'),
    btnThemeToggle: document.getElementById('btnThemeToggle'),
    btnHelpInfo: document.getElementById('btnHelpInfo'),
    homeGpsPill: document.getElementById('homeGpsPill'),
    homeGpsText: document.getElementById('homeGpsText'),
    walkGpsPill: document.getElementById('walkGpsPill'),
    walkGpsText: document.getElementById('walkGpsText'),
    iconCacheStatus: document.getElementById('iconCacheStatus'),
    btnNewWalk: document.getElementById('btnNewWalk'),
    btnImportWalk: document.getElementById('btnImportWalk'),
    btnBackupMenu: document.getElementById('btnBackupMenu'),
    fileImportInput: document.getElementById('fileImportInput'),
    walksTotalBadge: document.getElementById('walksTotalBadge'),
    walksListContainer: document.getElementById('walksListContainer'),

    btnBackHome: document.getElementById('btnBackHome'),
    walkTitleText: document.getElementById('walkTitleText'),
    walkMetaText: document.getElementById('walkMetaText'),
    btnShareWalk: document.getElementById('btnShareWalk'),
    btnEditWalkMeta: document.getElementById('btnEditWalkMeta'),
    btnEBirdWalk: document.getElementById('btnEBirdWalk'),
    btnToggleWalkEnd: document.getElementById('btnToggleWalkEnd'),
    tabBtnEntries: document.getElementById('tabBtnEntries'),
    tabBtnSpecies: document.getElementById('tabBtnSpecies'),
    tabBtnMap: document.getElementById('tabBtnMap'),

    panelEntries: document.getElementById('panelEntries'),
    panelSpecies: document.getElementById('panelSpecies'),
    panelMap: document.getElementById('panelMap'),
    entriesListContainer: document.getElementById('entriesListContainer'),
    speciesKpiGrid: document.getElementById('speciesKpiGrid'),
    ebirdWalkCardContainer: document.getElementById('ebirdWalkCardContainer'),
    speciesSummaryContainer: document.getElementById('speciesSummaryContainer'),
    walkMapContainer: document.getElementById('walkMapContainer'),

    listeningBanner: document.getElementById('listeningBanner'),
    listeningLiveText: document.getElementById('listeningLiveText'),
    quickConfirmCard: document.getElementById('quickConfirmCard'),
    btnManualSpecies: document.getElementById('btnManualSpecies'),
    btnMicRecord: document.getElementById('btnMicRecord'),
    btnQuickPhrase: document.getElementById('btnQuickPhrase'),

    modalBackdrop: document.getElementById('modalBackdrop'),
    modalSheet: document.getElementById('modalSheet'),
    snackbar: document.getElementById('snackbar')
  };

  let snackbarTimer = null;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function iconUrl(iconFilename) {
    return `./bird_icons/${encodeURIComponent((iconFilename || 'Unbekannt.png').normalize('NFC'))}`;
  }

  function showSnackbar(message, durationMs = 2800) {
    if (snackbarTimer) clearTimeout(snackbarTimer);
    el.snackbar.textContent = message;
    el.snackbar.classList.remove('hidden');
    snackbarTimer = setTimeout(() => {
      el.snackbar.classList.add('hidden');
    }, durationMs);
  }

  function applyTheme(theme) {
    state.theme = theme === 'night' ? 'night' : 'day';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('birdy_theme', state.theme);
    el.btnThemeToggle.textContent = state.theme === 'night' ? '🌙' : '☀️';
  }

  function openModal(html, onMount) {
    el.modalSheet.innerHTML = html;
    el.modalBackdrop.classList.remove('hidden');
    onMount?.(el.modalSheet);
  }

  function closeModal() {
    el.modalBackdrop.classList.add('hidden');
    el.modalSheet.innerHTML = '';
  }

  // =========================================================================
  // STARTSEITE ("Meine Spaziergänge" – FR-1.1)
  // =========================================================================

  async function refreshWalksList() {
    state.walks = await window.BirdyDB.getAllWalks();
    const count = state.walks.length;
    el.walksTotalBadge.textContent = count === 1 ? '1 Tour' : `${count} Touren`;

    if (count === 0) {
      el.walksListContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🐦</div>
          <h3>Noch keine Spaziergänge</h3>
          <p>Tippe oben auf <strong>„+ Neuer Spaziergang“</strong>, um unterwegs Vögel per Sprache zu zählen.</p>
        </div>
      `;
      return;
    }

    el.walksListContainer.innerHTML = state.walks
      .map((w) => {
        const stats = window.BirdyDB.computeWalkStats(w);
        const dateStr = window.BirdyDB.formatGermanDate(w.date || w.start_time);
        const startStr = window.BirdyDB.formatTimeHHMM(w.start_time);
        const endStr = w.end_time ? window.BirdyDB.formatTimeHHMM(w.end_time) : 'laufend';
        const isActive = !w.end_time;

        const previewIcons = stats.speciesSummary
          .slice(0, 5)
          .map(
            (s) =>
              `<img src="${iconUrl(s.icon)}" alt="${escapeHtml(s.species_de)}" loading="lazy" onerror="this.src='./bird_icons/Unbekannt.png'">`
          )
          .join('');

        const isExportedEBird = Boolean(w.ebird?.exported_at);
        const ebirdSpeciesCount =
          w.ebird?.species_count !== undefined
            ? w.ebird.species_count
            : !isActive
            ? window.BirdyExportImport.aggregateSpeciesForEBird(w).speciesCount
            : 0;

        let ebirdBadgeHtml = '';
        if (isExportedEBird) {
          ebirdBadgeHtml = '<span class="badge-pill badge-ebird-done" title="Bereits zu eBird exportiert">✓ eBird</span>';
        } else if (!isActive && ebirdSpeciesCount > 0) {
          ebirdBadgeHtml = '<span class="badge-pill badge-ebird-ready" title="eBird-Datei bereit zum Hochladen">🦅 eBird offen</span>';
        }

        return `
          <article class="walk-card${isActive ? ' is-active-walk' : ''}" data-walk-id="${escapeHtml(w.id)}">
            <div class="walk-card-top">
              <div>
                <h3 class="walk-card-title">${escapeHtml(w.name)}</h3>
                <div class="walk-card-date">${dateStr} · ${startStr} – ${endStr}${w.end_time ? ' Uhr' : ''}</div>
              </div>
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end;">
                ${ebirdBadgeHtml}
                ${w.imported ? '<span class="badge-pill badge-imported">Importiert</span>' : ''}
                ${isActive ? '<span class="badge-pill badge-active">● Aktiv</span>' : ''}
              </div>
            </div>
            <div class="walk-card-bottom">
              <div class="walk-stats-inline">
                <span><strong>${stats.speciesCount}</strong> ${stats.speciesCount === 1 ? 'Art' : 'Arten'}</span>
                <span><strong>${stats.totalBirds}</strong> Vögel</span>
              </div>
              <div class="walk-avatar-stack">${previewIcons}</div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // =========================================================================
  // NEUER SPAZIERGANG (FR-1.2)
  // =========================================================================

  function showNewWalkModal() {
    const suggestedName = window.BirdyDB.defaultWalkName(new Date());
    const nowDate = window.BirdyDB.formatGermanDate(new Date());
    const nowTime = window.BirdyDB.formatTimeHHMM(new Date());

    openModal(
      `
      <div class="sheet-header">
        <h3>Neuer Spaziergang</h3>
        <button type="button" class="icon-btn" data-close-modal>✕</button>
      </div>
      <form id="newWalkForm" style="display:flex;flex-direction:column;gap:12px;">
        <div class="form-field">
          <label for="walkNameInput">Name der Tour</label>
          <input type="text" id="walkNameInput" class="text-input" value="${escapeHtml(suggestedName)}" maxlength="80" required>
        </div>
        <div style="font-size:0.85rem;color:var(--text-secondary);font-weight:600;">
          📅 Datum (${nowDate}) und Startzeit (${nowTime} Uhr) werden automatisch erfasst.
        </div>
        <button type="submit" class="btn-primary">Spaziergang starten</button>
      </form>
      `,
      (sheet) => {
        const input = sheet.querySelector('#walkNameInput');
        setTimeout(() => {
          input?.focus();
          input?.select();
        }, 60);

        sheet.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);
        sheet.querySelector('#newWalkForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const name = input.value.trim() || suggestedName;
          const created = await window.BirdyDB.createWalk(name);
          closeModal();
          await openWalk(created.id, 'entries');
          showSnackbar('Spaziergang gestartet – bereit zum Einsprechen!');
        });
      }
    );
  }

  // =========================================================================
  // GEÖFFNETER SPAZIERGANG (FR-1.3, FR-1.4, FR-4)
  // =========================================================================

  /**
   * Aktualisiert die vorbereitete eBird-Datei automatisch, solange ein beendeter
   * Spaziergang noch nicht zu eBird exportiert wurde.
   */
  async function syncWalkEBirdIfPending(walk) {
    if (!walk || !walk.end_time) return walk;
    if (walk.ebird?.exported_at) return walk;
    walk.ebird = window.BirdyExportImport.generateWalkEBirdPackage(walk);
    return window.BirdyDB.saveWalk(walk);
  }

  async function openWalk(walkId, initialTab = null) {
    let walk = await window.BirdyDB.getWalk(walkId);
    if (!walk) {
      showSnackbar('Spaziergang konnte nicht geladen werden.');
      return;
    }

    if (walk.end_time && (!walk.ebird || !walk.ebird.csv) && !walk.ebird?.exported_at) {
      walk = await syncWalkEBirdIfPending(walk);
    }

    state.currentWalk = walk;
    if (initialTab) {
      state.activeTab = initialTab;
    }
    dismissQuickConfirm();

    el.homeScreen.classList.add('hidden');
    el.walkScreen.classList.remove('hidden');

    if (!state.mapInstance) {
      state.mapInstance = window.BirdyMapView.create(el.walkMapContainer, {
        onEditEntry: (entryId) => showEditEntryModal(entryId)
      });
    }

    renderCurrentWalk(true);
  }

  function closeWalkToHome() {
    if (state.recognizer?.shutdown) {
      state.recognizer.shutdown();
    } else if (state.recognizer?.isListening?.()) {
      state.recognizer.stop();
    }
    dismissQuickConfirm();
    state.currentWalk = null;
    el.walkScreen.classList.add('hidden');
    el.homeScreen.classList.remove('hidden');
    refreshWalksList();
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    el.tabBtnEntries.classList.toggle('is-active', tabName === 'entries');
    el.tabBtnSpecies.classList.toggle('is-active', tabName === 'species');
    el.tabBtnMap.classList.toggle('is-active', tabName === 'map');

    el.panelEntries.classList.toggle('hidden', tabName !== 'entries');
    el.panelSpecies.classList.toggle('hidden', tabName !== 'species');
    el.panelMap.classList.toggle('hidden', tabName !== 'map');

    if (tabName === 'map' && state.mapInstance && state.currentWalk) {
      const gpsFix = window.BirdyGPS.getStatus().fix;
      setTimeout(() => {
        state.mapInstance.setData(state.currentWalk.entries, gpsFix, true);
      }, 30);
    }
  }

  function renderCurrentWalk(autoFitMap = false) {
    const walk = state.currentWalk;
    if (!walk) return;

    const stats = window.BirdyDB.computeWalkStats(walk);
    const dateStr = window.BirdyDB.formatGermanDate(walk.date || walk.start_time);
    const startStr = window.BirdyDB.formatTimeHHMM(walk.start_time);
    const endStr = walk.end_time ? `${window.BirdyDB.formatTimeHHMM(walk.end_time)} Uhr` : 'laufend';

    el.walkTitleText.textContent = walk.name;
    el.walkMetaText.textContent = `${dateStr} · ${startStr} – ${endStr}`;

    if (walk.end_time) {
      el.btnToggleWalkEnd.textContent = '✓ Beendet (Fortsetzen?)';
    } else {
      el.btnToggleWalkEnd.textContent = 'Spaziergang beenden';
    }

    if (el.btnEBirdWalk) {
      const showEBirdBtn = Boolean(walk.end_time || walk.ebird?.exported_at);
      el.btnEBirdWalk.classList.toggle('hidden', !showEBirdBtn);
      if (walk.ebird?.exported_at) {
        el.btnEBirdWalk.textContent = '✓ eBird';
        el.btnEBirdWalk.classList.add('is-exported');
        el.btnEBirdWalk.title = 'Bereits zu eBird exportiert';
      } else {
        el.btnEBirdWalk.textContent = '🦅 eBird';
        el.btnEBirdWalk.classList.remove('is-exported');
        el.btnEBirdWalk.title = 'eBird-Export starten';
      }
    }

    el.tabBtnEntries.textContent = `Einträge (${stats.entryCount})`;
    el.tabBtnSpecies.textContent = `Arten (${stats.speciesCount})`;

    renderEntriesPanel(walk);
    renderSpeciesPanel(walk, stats);

    if (state.mapInstance) {
      const gpsFix = window.BirdyGPS.getStatus().fix;
      state.mapInstance.setData(walk.entries, gpsFix, autoFitMap);
    }

    switchTab(state.activeTab);
  }

  function obsTypeLabel(obs) {
    if (obs === 'gesehen') return '👁 gesehen';
    if (obs === 'gehört') return '🔊 gehört';
    return 'erfasst';
  }

  function renderEntriesPanel(walk) {
    const entries = Array.isArray(walk.entries) ? walk.entries.slice() : [];
    if (entries.length === 0) {
      el.entriesListContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🎙️</div>
          <h3>Bereit für deine erste Beobachtung</h3>
          <p>Tippe unten auf das große <strong>Mikrofon</strong> und sprich z. B.:<br>
          <em>„10 Graugänse gesehen“</em> oder <em>„einen Kleiber“</em>.</p>
        </div>
      `;
      return;
    }

    // Neueste Einträge zuerst, damit man im Feld sofort die letzte Zählung oben sieht
    entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    el.entriesListContainer.innerHTML = entries
      .map((e) => {
        const timeStr = window.BirdyDB.formatTimeHHMM(e.timestamp, true);
        const hasGps = typeof e.lat === 'number' && typeof e.lon === 'number';
        const gpsBadge = hasGps
          ? `📍${typeof e.accuracy_m === 'number' ? ` ±${Math.round(e.accuracy_m)}m` : ''}`
          : 'ohne GPS';

        return `
          <div class="entry-card" data-entry-id="${escapeHtml(e.id)}">
            <img class="bird-avatar" src="${iconUrl(e.icon)}" alt="${escapeHtml(e.species_de)}" loading="lazy" onerror="this.src='./bird_icons/Unbekannt.png'">
            <div class="entry-info">
              <div class="entry-species-row">
                <span class="entry-species">${escapeHtml(e.species_de)}</span>
              </div>
              <div class="entry-submeta">
                <span class="obs-tag" data-obs="${escapeHtml(e.observation_type)}">${obsTypeLabel(e.observation_type)}</span>
                <span>🕒 ${timeStr}</span>
                <span>${gpsBadge}</span>
              </div>
            </div>
            <div class="entry-count-badge">${e.count}×</div>
          </div>
        `;
      })
      .join('');
  }

  function renderSpeciesPanel(walk, stats) {
    el.speciesKpiGrid.innerHTML = `
      <div class="kpi-box">
        <div class="kpi-value">${stats.speciesCount}</div>
        <div class="kpi-label">Verschiedene Arten</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-value">${stats.totalBirds}</div>
        <div class="kpi-label">Gezählte Vögel</div>
      </div>
    `;

    if (el.ebirdWalkCardContainer) {
      if (!walk.end_time && !walk.ebird?.exported_at) {
        el.ebirdWalkCardContainer.innerHTML = '';
      } else if (walk.ebird?.exported_at) {
        const expDate = window.BirdyDB.formatGermanDate(walk.ebird.exported_at);
        const expTime = window.BirdyDB.formatTimeHHMM(walk.ebird.exported_at);
        const spCount = walk.ebird.species_count ?? stats.speciesCount;
        const bCount = walk.ebird.bird_count ?? stats.totalBirds;
        el.ebirdWalkCardContainer.innerHTML = `
          <div class="ebird-status-card is-exported">
            <div class="ebird-card-head">
              <div>
                <div class="ebird-card-title">✓ Zu eBird exportiert</div>
                <div class="ebird-card-sub">
                  Exportiert am ${expDate} um ${expTime} Uhr (${spCount} ${spCount === 1 ? 'Art' : 'Arten'} · ${bCount} Vögel) – gegen Mehrfach-Export markiert.
                </div>
              </div>
              <button type="button" class="btn-secondary btn-sm" id="btnOpenEBirdFromCard">Details</button>
            </div>
          </div>
        `;
      } else {
        const pkg =
          walk.ebird && typeof walk.ebird.csv === 'string'
            ? walk.ebird
            : window.BirdyExportImport.generateWalkEBirdPackage(walk);
        if (pkg.species_count === 0) {
          el.ebirdWalkCardContainer.innerHTML = `
            <div class="ebird-status-card" style="border-color:var(--border-strong);">
              <div class="ebird-card-sub" style="margin:0;">
                ℹ️ Für eBird sind noch keine benannten Arten vorhanden („Unbekannter Vogel“ wird beim eBird-Export weggelassen).
              </div>
            </div>
          `;
        } else {
          const omittedHint =
            pkg.omitted_unknown_birds > 0
              ? ` · ${pkg.omitted_unknown_birds}× Unbekannter Vogel weggelassen`
              : '';
          el.ebirdWalkCardContainer.innerHTML = `
            <div class="ebird-status-card">
              <div>
                <div class="ebird-card-title">📄 eBird-Datei fertig erzeugt</div>
                <div class="ebird-card-sub">
                  <strong>${escapeHtml(pkg.filename)}</strong><br>
                  ${pkg.species_count} ${pkg.species_count === 1 ? 'Art' : 'Arten'} · ${pkg.bird_count} Vögel zusammengefasst${omittedHint}
                </div>
              </div>
              <button type="button" class="btn-ebird-upload" id="btnOpenEBirdFromCard">
                <span>🦅</span>
                <span>Export zu eBird starten</span>
              </button>
            </div>
          `;
        }
      }
      el.ebirdWalkCardContainer
        .querySelector('#btnOpenEBirdFromCard')
        ?.addEventListener('click', () => showEBirdExportModal());
    }

    if (stats.speciesSummary.length === 0) {
      el.speciesSummaryContainer.innerHTML = `
        <div class="empty-state">
          <p>Sobald Vögel gezählt wurden, erscheint hier die gruppierte Arten-Bilanz.</p>
        </div>
      `;
      return;
    }

    el.speciesSummaryContainer.innerHTML = stats.speciesSummary
      .map((s) => {
        const entryWord = s.entryCount === 1 ? '1 Eintrag' : `${s.entryCount} Einträge`;
        const indWord = s.totalCount === 1 ? '1 Individuum' : `${s.totalCount} Individuen`;
        const detailParts = [entryWord];
        if (s.gesehenCount > 0) detailParts.push(`${s.gesehenCount} gesehen`);
        if (s.gehoertCount > 0) detailParts.push(`${s.gehoertCount} gehört`);

        return `
          <div class="entry-card" style="cursor:default;">
            <img class="bird-avatar" src="${iconUrl(s.icon)}" alt="${escapeHtml(s.species_de)}" loading="lazy" onerror="this.src='./bird_icons/Unbekannt.png'">
            <div class="entry-info">
              <div class="entry-species">${escapeHtml(s.species_de)}</div>
              <div class="entry-submeta">
                <span>${indWord} · ${detailParts.join(' · ')}</span>
              </div>
            </div>
            <div class="entry-count-badge">${s.totalCount}</div>
          </div>
        `;
      })
      .join('');
  }

  // =========================================================================
  // SPRACHEINGABE & SOFORT-SPEICHERUNG MIT SCHNELLKORREKTUR (FR-2.1 bis FR-2.5)
  // =========================================================================

  function initSpeechRecognizer() {
    state.recognizer = window.BirdySpeech.createRecognizer({
      onStart() {
        dismissQuickConfirm();
        el.btnMicRecord.classList.add('is-recording');
        el.listeningLiveText.textContent = 'Bitte jetzt sprechen …';
        el.listeningBanner.classList.remove('hidden');
      },
      onInterim(text) {
        el.listeningLiveText.textContent = `„${text}“`;
      },
      onFinalResult(transcript) {
        el.listeningBanner.classList.add('hidden');
        el.btnMicRecord.classList.remove('is-recording');
        handleSpokenPhrase(transcript);
      },
      onEmpty() {
        el.listeningBanner.classList.add('hidden');
        el.btnMicRecord.classList.remove('is-recording');
        showSnackbar('Keine Sprache erkannt – bitte erneut antippen.');
      },
      onError(code, msg) {
        el.listeningBanner.classList.add('hidden');
        el.btnMicRecord.classList.remove('is-recording');
        if (
          code === 'unsupported' ||
          code === 'network' ||
          code === 'not-allowed' ||
          code === 'service-not-allowed'
        ) {
          showSnackbar(msg, 3800);
          showQuickPhraseModal(msg);
        } else {
          // Längere Anzeige, damit das Diagnose-Protokoll am iPhone lesbar ist
          showSnackbar(msg, 9000);
        }
      },
      onEnd() {
        el.listeningBanner.classList.add('hidden');
        el.btnMicRecord.classList.remove('is-recording');
      }
    });
  }

  async function handleSpokenPhrase(rawTranscript) {
    if (!state.currentWalk) return;
    const parsed = window.BirdySpeech.parseTranscript(rawTranscript);

    // Falls überhaupt keine Vogelart zugeordnet werden konnte -> Manuelle Auswahl mit Vorbelegung öffnen
    if (!parsed.species_de) {
      showSnackbar(`„${rawTranscript}“ – bitte Vogelart auswählen.`);
      showSpeciesPickerModal({
        initialCount: parsed.count,
        initialObsType: parsed.observation_type,
        initialQuery: parsed.cleaned_query,
        rawTranscript: parsed.raw_transcript
      });
      return;
    }

    await recordObservation({
      species_de: parsed.species_de,
      icon: parsed.icon,
      count: parsed.count,
      observation_type: parsed.observation_type,
      raw_transcript: parsed.raw_transcript,
      isAmbiguous: parsed.isAmbiguous,
      candidates: parsed.candidates
    });
  }

  async function recordObservation({
    species_de,
    icon,
    count,
    observation_type,
    raw_transcript = '',
    isAmbiguous = false,
    candidates = []
  }) {
    if (!state.currentWalk) return;

    const gpsSnap = window.BirdyGPS.getSnapshotForNewEntry();
    const { walk, entry } = await window.BirdyDB.addEntry(state.currentWalk.id, {
      species_de,
      icon,
      count,
      observation_type,
      lat: gpsSnap.lat,
      lon: gpsSnap.lon,
      accuracy_m: gpsSnap.accuracy_m,
      raw_transcript
    });

    state.currentWalk = await syncWalkEBirdIfPending(walk);
    renderCurrentWalk(state.activeTab === 'map');

    // FR-3.3: 10 Sekunden lang auf noch präziseren Satelliten-Fix lauschen und automatisch nachschärfen
    window.BirdyGPS.registerForRefinement(
      walk.id,
      entry.id,
      entry.accuracy_m,
      async (betterCoords) => {
        const res = await window.BirdyDB.updateEntry(walk.id, entry.id, betterCoords);
        if (res && state.currentWalk && state.currentWalk.id === walk.id) {
          state.currentWalk = res.walk;
          renderCurrentWalk(false);
        }
      }
    );

    showQuickConfirmCard(entry, isAmbiguous, candidates);
  }

  function dismissQuickConfirm() {
    if (state.lastConfirm?.timerId) {
      clearTimeout(state.lastConfirm.timerId);
    }
    state.lastConfirm = null;
    el.quickConfirmCard.classList.add('hidden');
    el.quickConfirmCard.innerHTML = '';
  }

  function showQuickConfirmCard(entry, isAmbiguous = false, candidates = []) {
    if (state.lastConfirm?.timerId) {
      clearTimeout(state.lastConfirm.timerId);
    }

    el.quickConfirmCard.classList.toggle('is-ambiguous', Boolean(isAmbiguous));

    const showCandidates = isAmbiguous && Array.isArray(candidates) && candidates.length > 1;
    const candidatesHtml = showCandidates
      ? `
        <div class="qc-candidates">
          <div class="qc-candidates-title">Ähnliche Arten – 1 Tipp zum Wechseln:</div>
          <div class="qc-candidate-chips">
            ${candidates
              .map(
                (c) => `
              <button type="button" class="candidate-chip${c.species_de === entry.species_de ? ' is-chosen' : ''}" data-pick-species="${escapeHtml(c.species_de)}">
                <img src="${iconUrl(c.icon)}" alt="" onerror="this.src='./bird_icons/Unbekannt.png'">
                <span>${escapeHtml(c.species_de)}</span>
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      `
      : '';

    const timeStr = window.BirdyDB.formatTimeHHMM(entry.timestamp);
    const nextObsToggle =
      entry.observation_type === 'gesehen'
        ? 'gehört'
        : entry.observation_type === 'gehört'
          ? 'unbestimmt'
          : 'gesehen';

    el.quickConfirmCard.innerHTML = `
      <div class="qc-top">
        <img class="qc-avatar" src="${iconUrl(entry.icon)}" alt="${escapeHtml(entry.species_de)}" onerror="this.src='./bird_icons/Unbekannt.png'">
        <div class="qc-main">
          <div class="qc-species">${escapeHtml(entry.species_de)}</div>
          <div class="qc-transcript">${
            entry.raw_transcript
              ? `„${escapeHtml(entry.raw_transcript)}“ · ${timeStr}`
              : `Gespeichert um ${timeStr} Uhr`
          }</div>
        </div>
        <div class="qc-stepper">
          <button type="button" class="qc-step-btn" data-qc-action="dec" aria-label="Anzahl verringern">−</button>
          <span class="qc-count-val">${entry.count}</span>
          <button type="button" class="qc-step-btn" data-qc-action="inc" aria-label="Anzahl erhöhen">+</button>
        </div>
      </div>
      ${candidatesHtml}
      <div class="qc-actions">
        <button type="button" class="qc-btn qc-btn-undo" data-qc-action="undo">↩ Rückgängig</button>
        <button type="button" class="qc-btn" data-qc-action="toggle-obs">${obsTypeLabel(entry.observation_type)}</button>
        <button type="button" class="qc-btn" data-qc-action="change-species">Art ändern</button>
        <button type="button" class="qc-btn" data-qc-action="close">OK</button>
      </div>
    `;

    el.quickConfirmCard.classList.remove('hidden');

    // Bei eindeutiger Erkennung nach 10s sanft ausblenden; bei Rückfrage stehen lassen bis Nutzer wählt
    const timerId = isAmbiguous
      ? null
      : setTimeout(() => {
          dismissQuickConfirm();
        }, 10000);

    state.lastConfirm = {
      entryId: entry.id,
      isAmbiguous,
      candidates,
      nextObsToggle,
      timerId
    };
  }

  // Klick-Handler innerhalb der Schnellkorrektur-Karte (FR-2.4 & FR-2.5)
  el.quickConfirmCard.addEventListener('click', async (e) => {
    if (!state.currentWalk || !state.lastConfirm) return;
    const walkId = state.currentWalk.id;
    const entryId = state.lastConfirm.entryId;
    const currentEntry = state.currentWalk.entries.find((x) => x.id === entryId);
    if (!currentEntry) {
      dismissQuickConfirm();
      return;
    }

    const pickChip = e.target.closest('[data-pick-species]');
    if (pickChip) {
      const spName = pickChip.dataset.pickSpecies;
      const spObj = window.BirdySpeech.findSpeciesByName(spName);
      if (spObj) {
        const res = await window.BirdyDB.updateEntry(walkId, entryId, {
          species_de: spObj.species_de,
          icon: spObj.icon
        });
        if (res) {
          state.currentWalk = await syncWalkEBirdIfPending(res.walk);
          renderCurrentWalk(false);
          showQuickConfirmCard(res.entry, false, state.lastConfirm.candidates);
        }
      }
      return;
    }

    const actBtn = e.target.closest('[data-qc-action]');
    if (!actBtn) return;
    const act = actBtn.dataset.qcAction;

    if (act === 'inc' || act === 'dec') {
      const nextCount = act === 'inc' ? currentEntry.count + 1 : Math.max(1, currentEntry.count - 1);
      const res = await window.BirdyDB.updateEntry(walkId, entryId, { count: nextCount });
      if (res) {
        state.currentWalk = await syncWalkEBirdIfPending(res.walk);
        renderCurrentWalk(false);
        showQuickConfirmCard(res.entry, state.lastConfirm.isAmbiguous, state.lastConfirm.candidates);
      }
    } else if (act === 'toggle-obs') {
      const res = await window.BirdyDB.updateEntry(walkId, entryId, {
        observation_type: state.lastConfirm.nextObsToggle
      });
      if (res) {
        state.currentWalk = await syncWalkEBirdIfPending(res.walk);
        renderCurrentWalk(false);
        showQuickConfirmCard(res.entry, state.lastConfirm.isAmbiguous, state.lastConfirm.candidates);
      }
    } else if (act === 'undo') {
      const updatedWalk = await window.BirdyDB.deleteEntry(walkId, entryId);
      if (updatedWalk) {
        state.currentWalk = await syncWalkEBirdIfPending(updatedWalk);
        renderCurrentWalk(false);
      }
      dismissQuickConfirm();
      showSnackbar('Eintrag rückgängig gemacht.');
    } else if (act === 'change-species') {
      const keepCandidates = state.lastConfirm.candidates;
      showSpeciesPickerModal({
        replaceEntryId: entryId,
        initialCount: currentEntry.count,
        initialObsType: currentEntry.observation_type,
        onPicked: (updatedEntry) => {
          showQuickConfirmCard(updatedEntry, false, keepCandidates);
        }
      });
    } else if (act === 'close') {
      dismissQuickConfirm();
    }
  });

  // =========================================================================
  // MANUELLE ARTENAUSWAHL & TASTATUR-/OFFLINE-DIKTAT (FR-2.5)
  // =========================================================================

  function startWebSpeechRecording() {
    if (!state.recognizer) initSpeechRecognizer();
    if (!state.recognizer.supported) {
      showQuickPhraseModal('Dein Browser unterstützt keine direkte Web-Speech-Aufnahme – nutze hier das iPhone-Tastaturdiktat:');
      return;
    }
    if (state.recognizer.isListening()) {
      state.recognizer.stop();
    } else {
      state.recognizer.start();
    }
  }

  function showQuickPhraseModal(helperNotice = '') {
    const canTryWebSpeech = Boolean(state.recognizer?.supported);
    openModal(
      `
      <div class="sheet-header">
        <h3>Beobachtung diktieren</h3>
        <button type="button" class="icon-btn" data-close-modal>✕</button>
      </div>
      ${
        helperNotice
          ? `<div style="padding:8px 10px;border-radius:10px;background:var(--amber-bg);color:var(--amber-text);font-size:0.82rem;font-weight:700;">${escapeHtml(helperNotice)}</div>`
          : ''
      }
      <p style="margin:0;font-size:0.85rem;color:var(--text-secondary);">
        Tippe unten rechts auf das <strong>Mikrofon-Symbol der iPhone-Tastatur</strong> (funktioniert auf neueren iPhones auch <strong>offline</strong>) und sprich z. B. <em>„10 Graugänse gesehen“</em>.
      </p>
      <form id="quickPhraseForm" style="display:flex;flex-direction:column;gap:12px;">
        <input type="text" id="phraseInput" class="text-input" placeholder="z. B. 10 Graugänse gesehen" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" required>
        <button type="submit" class="btn-primary">Beobachtung speichern</button>
      </form>
      ${
        canTryWebSpeech
          ? `<button type="button" class="btn-secondary btn-sm" id="btnTryWebSpeech" style="align-self:center;">🎙️ Live-Mikrofon (Web Speech) testen</button>`
          : ''
      }
      `,
      (sheet) => {
        const input = sheet.querySelector('#phraseInput');
        // Synchroner Fokus im Klick-Event, damit iOS die Tastatur direkt öffnet
        input?.focus();
        sheet.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);
        sheet.querySelector('#quickPhraseForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const phrase = input.value.trim();
          if (!phrase) return;
          closeModal();
          await handleSpokenPhrase(phrase);
        });
        sheet.querySelector('#btnTryWebSpeech')?.addEventListener('click', () => {
          closeModal();
          startWebSpeechRecording();
        });
      }
    );
  }

  function showSpeciesPickerModal(opts = {}) {
    let count = opts.initialCount || 1;
    let obsType = opts.initialObsType || 'gesehen';
    const replaceEntryId = opts.replaceEntryId || null;

    openModal(
      `
      <div class="sheet-header">
        <h3>${replaceEntryId ? 'Vogelart ändern' : 'Vogelart auswählen'}</h3>
        <button type="button" class="icon-btn" data-close-modal>✕</button>
      </div>

      ${
        replaceEntryId
          ? ''
          : `
      <div class="picker-controls-row">
        <div class="qc-stepper">
          <button type="button" class="qc-step-btn" id="pickerDecBtn">−</button>
          <span class="qc-count-val" id="pickerCountVal">${count}</span>
          <button type="button" class="qc-step-btn" id="pickerIncBtn">+</button>
        </div>
        <div class="obs-segmented" id="pickerObsSeg">
          <button type="button" class="obs-seg-btn${obsType === 'gesehen' ? ' is-active' : ''}" data-obs="gesehen">👁 gesehen</button>
          <button type="button" class="obs-seg-btn${obsType === 'gehört' ? ' is-active' : ''}" data-obs="gehört">🔊 gehört</button>
          <button type="button" class="obs-seg-btn${obsType === 'unbestimmt' ? ' is-active' : ''}" data-obs="unbestimmt">Standard</button>
        </div>
      </div>
      `
      }

      <input type="search" id="speciesSearchInput" class="text-input" placeholder="Vogelart suchen (z. B. Kleiber, Graugans …)" value="${escapeHtml(opts.initialQuery || '')}" autocomplete="off">
      <div class="species-picker-list" id="speciesPickerList"></div>
      `,
      (sheet) => {
        const searchInput = sheet.querySelector('#speciesSearchInput');
        const listEl = sheet.querySelector('#speciesPickerList');
        const countValEl = sheet.querySelector('#pickerCountVal');

        function renderResults(q) {
          const matches = window.BirdySpeech.searchCatalog(q, 50);
          if (!matches.length) {
            listEl.innerHTML = `<div style="padding:16px;text-align:center;color:var(--text-secondary);font-weight:600;">Keine passende Art gefunden.</div>`;
            return;
          }
          listEl.innerHTML = matches
            .map(
              (sp) => `
              <button type="button" class="species-pick-item" data-species="${escapeHtml(sp.species_de)}">
                <img src="${iconUrl(sp.icon)}" alt="" loading="lazy" onerror="this.src='./bird_icons/Unbekannt.png'">
                <div class="species-pick-meta">
                  <div class="species-pick-name">${escapeHtml(sp.species_de)}</div>
                  ${
                    sp.status
                      ? `<div class="species-pick-sub">${escapeHtml(sp.status)}${sp.season ? ` · Monate ${escapeHtml(sp.season)}` : ''}</div>`
                      : ''
                  }
                </div>
              </button>
            `
            )
            .join('');
        }

        renderResults(opts.initialQuery || '');
        setTimeout(() => searchInput?.focus(), 60);

        sheet.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);

        sheet.querySelector('#pickerDecBtn')?.addEventListener('click', () => {
          count = Math.max(1, count - 1);
          if (countValEl) countValEl.textContent = count;
        });

        sheet.querySelector('#pickerIncBtn')?.addEventListener('click', () => {
          count += 1;
          if (countValEl) countValEl.textContent = count;
        });

        sheet.querySelector('#pickerObsSeg')?.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-obs]');
          if (!btn) return;
          obsType = btn.dataset.obs;
          sheet.querySelectorAll('#pickerObsSeg .obs-seg-btn').forEach((b) => {
            b.classList.toggle('is-active', b.dataset.obs === obsType);
          });
        });

        searchInput?.addEventListener('input', () => {
          renderResults(searchInput.value);
        });

        listEl.addEventListener('click', async (e) => {
          const item = e.target.closest('[data-species]');
          if (!item || !state.currentWalk) return;
          const spObj = window.BirdySpeech.findSpeciesByName(item.dataset.species);
          if (!spObj) return;

          closeModal();

          if (replaceEntryId) {
            const res = await window.BirdyDB.updateEntry(state.currentWalk.id, replaceEntryId, {
              species_de: spObj.species_de,
              icon: spObj.icon
            });
            if (res) {
              state.currentWalk = await syncWalkEBirdIfPending(res.walk);
              renderCurrentWalk(false);
              opts.onPicked?.(res.entry);
            }
          } else {
            await recordObservation({
              species_de: spObj.species_de,
              icon: spObj.icon,
              count,
              observation_type: obsType,
              raw_transcript: opts.rawTranscript || ''
            });
          }
        });
      }
    );
  }

  // =========================================================================
  // EINZELNEN EINTRAG BEARBEITEN / LÖSCHEN (FR-4.1)
  // =========================================================================

  function showEditEntryModal(entryId) {
    if (!state.currentWalk) return;
    const entry = state.currentWalk.entries.find((e) => e.id === entryId);
    if (!entry) return;

    let count = entry.count;
    let obsType = entry.observation_type || 'unbestimmt';
    let currentSpecies = entry.species_de;
    let currentIcon = entry.icon;

    openModal(
      `
      <div class="sheet-header">
        <h3>Beobachtung bearbeiten</h3>
        <button type="button" class="icon-btn" data-close-modal>✕</button>
      </div>

      <div style="display:flex;align-items:center;gap:12px;padding:10px;background:var(--bg-app);border-radius:14px;border:1.5px solid var(--border-color);">
        <img id="editEntryAvatar" class="bird-avatar" src="${iconUrl(currentIcon)}" alt="" onerror="this.src='./bird_icons/Unbekannt.png'">
        <div style="flex:1;min-width:0;">
          <div id="editEntrySpeciesName" style="font-size:1.08rem;font-weight:800;">${escapeHtml(currentSpecies)}</div>
          <div style="font-size:0.8rem;color:var(--text-secondary);">🕒 ${window.BirdyDB.formatTimeHHMM(entry.timestamp, true)} Uhr</div>
        </div>
        <button type="button" class="btn-secondary btn-sm" id="btnSwapSpecies">Art ändern</button>
      </div>

      <div class="form-field">
        <label>Anzahl</label>
        <div style="display:flex;align-items:center;gap:10px;">
          <button type="button" class="btn-secondary" id="editDecBtn" style="width:54px;font-size:1.3rem;">−</button>
          <input type="number" id="editCountInput" class="text-input" value="${count}" min="1" max="50000" style="text-align:center;font-size:1.2rem;font-weight:800;">
          <button type="button" class="btn-secondary" id="editIncBtn" style="width:54px;font-size:1.3rem;">+</button>
        </div>
      </div>

      <div class="form-field">
        <label>Beobachtungstyp</label>
        <div class="obs-segmented" id="editObsSeg" style="display:grid;grid-template-columns:1fr 1fr 1fr;">
          <button type="button" class="obs-seg-btn${obsType === 'gesehen' ? ' is-active' : ''}" data-obs="gesehen">👁 gesehen</button>
          <button type="button" class="obs-seg-btn${obsType === 'gehört' ? ' is-active' : ''}" data-obs="gehört">🔊 gehört</button>
          <button type="button" class="obs-seg-btn${obsType === 'unbestimmt' ? ' is-active' : ''}" data-obs="unbestimmt">Standard</button>
        </div>
      </div>

      ${
        entry.raw_transcript
          ? `<div style="font-size:0.8rem;color:var(--text-muted);">Gesprochener Rohtext: <em>„${escapeHtml(entry.raw_transcript)}“</em></div>`
          : ''
      }

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px;">
        <button type="button" class="btn-danger" id="btnDeleteEntry">🗑 Löschen</button>
        <button type="button" class="btn-primary" id="btnSaveEntry">Speichern</button>
      </div>
      `,
      (sheet) => {
        const countInput = sheet.querySelector('#editCountInput');
        sheet.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);

        sheet.querySelector('#editDecBtn')?.addEventListener('click', () => {
          const val = Math.max(1, (parseInt(countInput.value, 10) || 1) - 1);
          countInput.value = val;
        });

        sheet.querySelector('#editIncBtn')?.addEventListener('click', () => {
          const val = (parseInt(countInput.value, 10) || 1) + 1;
          countInput.value = val;
        });

        sheet.querySelector('#editObsSeg')?.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-obs]');
          if (!btn) return;
          obsType = btn.dataset.obs;
          sheet.querySelectorAll('#editObsSeg .obs-seg-btn').forEach((b) => {
            b.classList.toggle('is-active', b.dataset.obs === obsType);
          });
        });

        sheet.querySelector('#btnSwapSpecies')?.addEventListener('click', () => {
          showSpeciesPickerModal({
            replaceEntryId: entry.id,
            onPicked: () => showSnackbar('Vogelart aktualisiert.')
          });
        });

        sheet.querySelector('#btnDeleteEntry')?.addEventListener('click', async () => {
          const updatedWalk = await window.BirdyDB.deleteEntry(state.currentWalk.id, entry.id);
          if (updatedWalk) {
            state.currentWalk = await syncWalkEBirdIfPending(updatedWalk);
            renderCurrentWalk(false);
          }
          closeModal();
          showSnackbar('Eintrag gelöscht.');
        });

        sheet.querySelector('#btnSaveEntry')?.addEventListener('click', async () => {
          const nextCount = Math.max(1, parseInt(countInput.value, 10) || 1);
          const res = await window.BirdyDB.updateEntry(state.currentWalk.id, entry.id, {
            count: nextCount,
            observation_type: obsType
          });
          if (res) {
            state.currentWalk = await syncWalkEBirdIfPending(res.walk);
            renderCurrentWalk(false);
          }
          closeModal();
          showSnackbar('Änderungen gespeichert.');
        });
      }
    );
  }

  // =========================================================================
  // SPAZIERGANG BEENDEN, BEARBEITEN & LÖSCHEN (FR-1.4)
  // =========================================================================

  async function toggleWalkEnd() {
    if (!state.currentWalk) return;
    if (!state.currentWalk.end_time) {
      if (state.recognizer?.shutdown) state.recognizer.shutdown();
      state.currentWalk.end_time = window.BirdyDB.formatLocalISO(new Date());
      // Sofort nach Abschluss die eBird-Record-CSV erzeugen und am Spaziergang ablegen
      state.currentWalk.ebird = window.BirdyExportImport.generateWalkEBirdPackage(state.currentWalk);
      state.currentWalk = await window.BirdyDB.saveWalk(state.currentWalk);
      state.activeTab = 'species';
      renderCurrentWalk(true);

      const spCount = state.currentWalk.ebird?.species_count || 0;
      if (spCount > 0) {
        showSnackbar(
          `Spaziergang beendet – eBird-Datei (${spCount} ${spCount === 1 ? 'Art' : 'Arten'}) sofort erzeugt!`,
          3600
        );
      } else {
        showSnackbar('Spaziergang beendet – Auswertung bereit!');
      }
    } else {
      if (state.currentWalk.ebird?.exported_at) {
        const ok = window.confirm(
          'Dieser Spaziergang wurde bereits als „zu eBird exportiert“ markiert. Trotzdem wieder öffnen und weiterzählen?'
        );
        if (!ok) return;
      }
      state.currentWalk.end_time = null;
      state.currentWalk = await window.BirdyDB.saveWalk(state.currentWalk);
      state.activeTab = 'entries';
      renderCurrentWalk(false);
      showSnackbar('Spaziergang wieder geöffnet.');
    }
  }

  function toDatetimeLocalValue(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function showEditWalkMetaModal() {
    const walk = state.currentWalk;
    if (!walk) return;

    openModal(
      `
      <div class="sheet-header">
        <h3>Spaziergang bearbeiten</h3>
        <button type="button" class="icon-btn" data-close-modal>✕</button>
      </div>

      <form id="editWalkForm" style="display:flex;flex-direction:column;gap:12px;">
        <div class="form-field">
          <label for="editWalkName">Name</label>
          <input type="text" id="editWalkName" class="text-input" value="${escapeHtml(walk.name)}" required>
        </div>
        <div class="form-field">
          <label for="editWalkStart">Anfangszeit</label>
          <input type="datetime-local" id="editWalkStart" class="text-input" value="${toDatetimeLocalValue(walk.start_time)}" required>
        </div>
        <div class="form-field">
          <label for="editWalkEnd">Endzeit (leer lassen = noch aktiv)</label>
          <input type="datetime-local" id="editWalkEnd" class="text-input" value="${toDatetimeLocalValue(walk.end_time)}">
        </div>
        <button type="submit" class="btn-primary">Änderungen speichern</button>
      </form>

      <hr style="border:none;border-top:1px solid var(--border-color);margin:4px 0;">
      <button type="button" class="btn-danger" id="btnDeleteWholeWalk">🗑 Ganzen Spaziergang löschen</button>
      `,
      (sheet) => {
        sheet.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);

        sheet.querySelector('#editWalkForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const newName = sheet.querySelector('#editWalkName').value.trim();
          const newStartVal = sheet.querySelector('#editWalkStart').value;
          const newEndVal = sheet.querySelector('#editWalkEnd').value;

          if (newName) walk.name = newName;
          if (newStartVal) {
            const sd = new Date(newStartVal);
            if (!Number.isNaN(sd.getTime())) {
              walk.start_time = window.BirdyDB.formatLocalISO(sd);
              walk.date = window.BirdyDB.formatLocalDate(sd);
            }
          }
          if (newEndVal) {
            const ed = new Date(newEndVal);
            walk.end_time = !Number.isNaN(ed.getTime()) ? window.BirdyDB.formatLocalISO(ed) : null;
          } else {
            walk.end_time = null;
          }

          if (walk.end_time && !walk.ebird?.exported_at) {
            walk.ebird = window.BirdyExportImport.generateWalkEBirdPackage(walk);
          }
          state.currentWalk = await window.BirdyDB.saveWalk(walk);
          closeModal();
          renderCurrentWalk(false);
          showSnackbar('Spaziergang aktualisiert.');
        });

        sheet.querySelector('#btnDeleteWholeWalk')?.addEventListener('click', async () => {
          const ok = window.confirm(
            `Spaziergang „${walk.name}“ (${walk.entries.length} Einträge) wirklich unwiderruflich löschen?`
          );
          if (!ok) return;
          await window.BirdyDB.deleteWalk(walk.id);
          closeModal();
          closeWalkToHome();
          showSnackbar('Spaziergang gelöscht.');
        });
      }
    );
  }

  // =========================================================================
  // EXPORT, VERSAND & IMPORT ZWISCHEN NUTZERN (FR-5.1 bis FR-5.4)
  // =========================================================================

  function showShareWalkModal() {
    const walk = state.currentWalk;
    if (!walk) return;
    const isEBirdDone = Boolean(walk.ebird?.exported_at);

    openModal(
      `
      <div class="sheet-header">
        <h3>Spaziergang teilen & exportieren</h3>
        <button type="button" class="icon-btn" data-close-modal>✕</button>
      </div>
      <div class="share-options-grid">
        <button type="button" class="share-option-btn" data-share="ebird" style="border-color:${isEBirdDone ? 'var(--brand-accent)' : '#0284c7'};">
          <span class="share-opt-icon">${isEBirdDone ? '✅' : '🦅'}</span>
          <div>
            <div class="share-opt-title">${isEBirdDone ? 'eBird-Export (bereits exportiert)' : 'Zu eBird exportieren'}</div>
            <div class="share-opt-desc">${
              isEBirdDone
                ? `Exportiert am ${window.BirdyDB.formatGermanDate(walk.ebird.exported_at)} – geschützt vor Doppel-Upload.`
                : 'Offizielles eBird Record Format (.csv) speichern & eBird im Browser öffnen.'
            }</div>
          </div>
        </button>

        <button type="button" class="share-option-btn" data-share="birdy-json">
          <span class="share-opt-icon">🐦</span>
          <div>
            <div class="share-opt-title">Birdy-Datei teilen (.birdy.json)</div>
            <div class="share-opt-desc">Für andere Birdy-Nutzer (WhatsApp, AirDrop, Mail, Dateien) inkl. Karte & Icons.</div>
          </div>
        </button>

        <button type="button" class="share-option-btn" data-share="magic-link">
          <span class="share-opt-icon">🔗</span>
          <div>
            <div class="share-opt-title">1-Klick-Import-Link senden</div>
            <div class="share-opt-desc">Komprimierter Direktlink für WhatsApp / iMessage – Empfänger tippt nur auf den Link.</div>
          </div>
        </button>

        <button type="button" class="share-option-btn" data-share="text-report">
          <span class="share-opt-icon">📝</span>
          <div>
            <div class="share-opt-title">Lesbarer Textbericht</div>
            <div class="share-opt-desc">Übersichtliche Arten- & Eintragsliste für Empfänger ohne Birdy-App.</div>
          </div>
        </button>

        <button type="button" class="share-option-btn" data-share="csv">
          <span class="share-opt-icon">📊</span>
          <div>
            <div class="share-opt-title">CSV-Tabelle (Excel / Numbers)</div>
            <div class="share-opt-desc">Alle Beobachtungen mit Uhrzeit und GPS-Koordinaten als Tabelle.</div>
          </div>
        </button>
      </div>
      `,
      (sheet) => {
        sheet.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);

        sheet.addEventListener('click', async (e) => {
          const btn = e.target.closest('[data-share]');
          if (!btn) return;
          const mode = btn.dataset.share;
          closeModal();

          try {
            if (mode === 'ebird') {
              showEBirdExportModal();
              return;
            } else if (mode === 'birdy-json') {
              const res = await window.BirdyExportImport.shareWalkJSON(walk);
              if (res.method === 'download') showSnackbar('Birdy-Datei heruntergeladen.');
            } else if (mode === 'magic-link') {
              const link = await window.BirdyExportImport.createShareLink(walk);
              if (navigator.share) {
                try {
                  await navigator.share({
                    title: `Birdy Spaziergang: ${walk.name}`,
                    text: `Hier ist mein Birdy-Spaziergang „${walk.name}“ zum direkten Öffnen:`,
                    url: link
                  });
                  return;
                } catch (err) {
                  if (err?.name === 'AbortError') return;
                }
              }
              if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(link);
                showSnackbar('1-Klick-Import-Link in die Zwischenablage kopiert!');
              }
            } else if (mode === 'text-report') {
              const res = await window.BirdyExportImport.shareReadableText(walk);
              if (res.method === 'clipboard') {
                showSnackbar('Textbericht in die Zwischenablage kopiert!');
              }
            } else if (mode === 'csv') {
              const res = await window.BirdyExportImport.shareWalkCSV(walk);
              if (res.method === 'download') showSnackbar('CSV-Tabelle heruntergeladen.');
            }
          } catch (err) {
            showSnackbar('Teilen fehlgeschlagen: ' + (err.message || 'Unbekannter Fehler'));
          }
        });
      }
    );
  }

  // =========================================================================
  // EBIRD EXPORT & UPLOAD DIALOG (INKL. DOPPEL-EXPORT-SCHUTZ)
  // =========================================================================

  function showEBirdExportModal() {
    const walk = state.currentWalk;
    if (!walk) return;

    let pkg =
      walk.ebird && typeof walk.ebird.csv === 'string'
        ? walk.ebird
        : window.BirdyExportImport.generateWalkEBirdPackage(walk);

    if (pkg.species_count === 0) {
      showSnackbar('Keine benannten Vogelarten für eBird vorhanden („Unbekannter Vogel“ wird weggelassen).', 3600);
      return;
    }

    const isAlreadyExported = Boolean(walk.ebird?.exported_at);
    const expDate = isAlreadyExported ? window.BirdyDB.formatGermanDate(walk.ebird.exported_at) : '';
    const expTime = isAlreadyExported ? window.BirdyDB.formatTimeHHMM(walk.ebird.exported_at) : '';

    const countries = [
      { code: 'DE', label: 'DE – Deutschland' },
      { code: 'AT', label: 'AT – Österreich' },
      { code: 'CH', label: 'CH – Schweiz' },
      { code: 'NL', label: 'NL – Niederlande' },
      { code: 'DK', label: 'DK – Dänemark' },
      { code: 'ES', label: 'ES – Spanien' },
      { code: 'IT', label: 'IT – Italien' },
      { code: 'FR', label: 'FR – Frankreich' },
      { code: 'PL', label: 'PL – Polen' },
      { code: 'GB', label: 'GB – Großbritannien' },
      { code: 'SE', label: 'SE – Schweden' },
      { code: 'NO', label: 'NO – Norwegen' }
    ];

    const germanStates = window.BirdyExportImport.GERMAN_STATES || [];
    const meta = pkg.meta;
    const milesPreview = (Number(meta.distance_km || 0) * 0.621371).toFixed(2);
    const gpsHint =
      typeof meta.lat === 'number' && typeof meta.lon === 'number'
        ? `📍 Startpunkt: ${meta.lat.toFixed(5)}, ${meta.lon.toFixed(5)}`
        : '⚠️ Keine GPS-Koordinaten vorhanden (Ort bei eBird auf Karte wählen)';

    openModal(
      `
      <div class="sheet-header">
        <h3>🦅 Export zu eBird</h3>
        <button type="button" class="icon-btn" data-close-modal>✕</button>
      </div>

      ${
        isAlreadyExported
          ? `
        <div style="padding:11px 12px;border-radius:14px;background:var(--amber-bg);border:1.5px solid var(--amber-border);color:var(--amber-text);font-size:0.84rem;font-weight:700;display:flex;flex-direction:column;gap:8px;">
          <div>
            ⚠️ <strong>Bereits zu eBird exportiert!</strong><br>
            Dieser Spaziergang wurde am <strong>${expDate} um ${expTime} Uhr</strong> exportiert. Bitte nicht erneut bei eBird hochladen, um doppelte Checklisten zu vermeiden.
          </div>
          <button type="button" class="btn-secondary btn-sm" id="btnResetEBirdFlag" style="align-self:flex-start;">
            Markierung „Exportiert“ zurücksetzen
          </button>
        </div>
        `
          : ''
      }

      <div style="padding:11px 12px;border-radius:14px;background:var(--bg-app);border:1.5px solid var(--border-color);font-size:0.84rem;">
        <div style="font-weight:800;color:var(--text-primary);word-break:break-word;">📄 ${escapeHtml(pkg.filename)}</div>
        <div style="color:var(--text-secondary);font-weight:600;margin-top:2px;">
          <strong>${pkg.species_count}</strong> ${pkg.species_count === 1 ? 'Art' : 'Arten'} · <strong>${pkg.bird_count}</strong> Vögel zusammengefasst
          ${pkg.omitted_unknown_birds > 0 ? `<br>ℹ️ ${pkg.omitted_unknown_birds}× „Unbekannter Vogel“ automatisch weggelassen` : ''}
        </div>
        <div style="color:var(--text-muted);font-size:0.78rem;margin-top:3px;">${gpsHint}</div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;">
        <div class="form-field">
          <label for="ebLocName">Ortsname für eBird</label>
          <input type="text" id="ebLocName" class="text-input" value="${escapeHtml(meta.location_name)}" maxlength="80">
        </div>

        <div class="ebird-form-grid-2">
          <div class="form-field">
            <label for="ebCountry">Land</label>
            <select id="ebCountry" class="text-input">
              ${countries
                .map(
                  (c) =>
                    `<option value="${c.code}"${c.code === meta.country_code ? ' selected' : ''}>${escapeHtml(c.label)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="ebStateSelect">Bundesland / Region</label>
            <select id="ebStateSelect" class="text-input${meta.country_code !== 'DE' ? ' hidden' : ''}">
              ${germanStates
                .map(
                  (s) =>
                    `<option value="${s.code}"${s.code === meta.state_code ? ' selected' : ''}>${s.code} – ${escapeHtml(s.name)}</option>`
                )
                .join('')}
            </select>
            <input type="text" id="ebStateText" class="text-input${meta.country_code === 'DE' ? ' hidden' : ''}" value="${escapeHtml(meta.state_code)}" placeholder="z. B. TI, ZH, NH" maxlength="6">
          </div>
        </div>

        <div class="ebird-form-grid-2">
          <div class="form-field">
            <label for="ebProtocol">eBird-Protokoll</label>
            <select id="ebProtocol" class="text-input">
              <option value="Traveling"${meta.protocol === 'Traveling' ? ' selected' : ''}>Strecke (Traveling)</option>
              <option value="Stationary"${meta.protocol === 'Stationary' ? ' selected' : ''}>Standort (Stationary)</option>
              <option value="Incidental"${meta.protocol === 'Incidental' ? ' selected' : ''}>Zufällig (Incidental)</option>
            </select>
          </div>
          <div class="form-field">
            <label for="ebDistanceKm" id="ebDistLabel">Strecke km (${milesPreview} mi)</label>
            <input type="number" id="ebDistanceKm" class="text-input" step="0.1" min="0.1" max="200" value="${meta.distance_km}" ${meta.protocol !== 'Traveling' ? 'disabled' : ''}>
          </div>
        </div>

        <div class="ebird-form-grid-2">
          <div class="form-field">
            <label for="ebDuration">Dauer (Minuten)</label>
            <input type="number" id="ebDuration" class="text-input" step="1" min="1" max="1440" value="${meta.duration_min}" ${meta.protocol === 'Incidental' ? 'disabled' : ''}>
          </div>
          <div class="form-field">
            <label for="ebObservers">Beobachter</label>
            <input type="number" id="ebObservers" class="text-input" step="1" min="1" max="99" value="${meta.observers}">
          </div>
        </div>

        <label class="ebird-check-row">
          <input type="checkbox" id="ebComplete" ${meta.complete ? 'checked' : ''} ${meta.protocol === 'Incidental' ? 'disabled' : ''}>
          <span>Vollständige Liste (alle beobachteten Arten gemeldet)</span>
        </label>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;margin-top:2px;">
        <button type="button" class="${isAlreadyExported ? 'btn-secondary' : 'btn-primary'}" id="btnSaveEBirdFile">
          <span>💾</span>
          <span id="btnSaveEBirdFileLabel">1. eBird-Datei auf iPhone speichern (.csv)</span>
        </button>

        <a href="${window.BirdyExportImport.EBIRD_UPLOAD_URL}" target="_blank" rel="noopener noreferrer" class="btn-ebird-upload${isAlreadyExported ? ' is-disabled-look' : ''}" id="linkOpenEBirdWeb">
          <span>🦅</span>
          <span>2. eBird im Browser öffnen (Face ID Login) ↗</span>
        </a>

        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-secondary btn-sm" id="btnShareEBirdSheet" style="flex:1;">
            📤 Per Teilen / AirDrop senden
          </button>
          ${
            !isAlreadyExported
              ? `<button type="button" class="btn-secondary btn-sm" id="btnMarkEBirdDoneOnly" style="flex:1;">
                  ✓ Als exportiert markieren
                 </button>`
              : ''
          }
        </div>

        <div style="font-size:0.77rem;color:var(--text-secondary);line-height:1.38;padding:4px 2px 0;">
          💡 <strong>Bei eBird nach Face-ID-Login:</strong> Format <em>„eBird Record Format (Extended)“</em> (Datensatzformat) wählen und die gespeicherte <code>_ebird.csv</code> aus <em>Downloads</em> hochladen.
        </div>
      </div>
      `,
      (sheet) => {
        sheet.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);

        const locInput = sheet.querySelector('#ebLocName');
        const countrySel = sheet.querySelector('#ebCountry');
        const stateSel = sheet.querySelector('#ebStateSelect');
        const stateTxt = sheet.querySelector('#ebStateText');
        const protoSel = sheet.querySelector('#ebProtocol');
        const distInput = sheet.querySelector('#ebDistanceKm');
        const distLabel = sheet.querySelector('#ebDistLabel');
        const durInput = sheet.querySelector('#ebDuration');
        const obsInput = sheet.querySelector('#ebObservers');
        const compCheck = sheet.querySelector('#ebComplete');
        const saveBtnLabel = sheet.querySelector('#btnSaveEBirdFileLabel');

        let fileSavedInThisSession = false;

        function collectAndRebuildPackage() {
          const cCode = countrySel.value || 'DE';
          const sCode = (cCode === 'DE' ? stateSel.value : stateTxt.value).trim().toUpperCase();
          const proto = protoSel.value || 'Traveling';
          const distKm = Math.max(0.1, parseFloat(distInput.value) || 0.5);
          const durMin = Math.max(1, parseInt(durInput.value, 10) || 15);
          const obs = Math.max(1, parseInt(obsInput.value, 10) || 1);
          const comp = proto === 'Incidental' ? false : Boolean(compCheck.checked);

          // Lokale Nutzer-Vorlieben dauerhaft auf dem iPhone speichern
          window.BirdyExportImport.saveEBirdPrefs({
            country_code: cCode,
            state_code: sCode,
            observers: obs,
            complete: comp
          });

          pkg = window.BirdyExportImport.generateWalkEBirdPackage(walk, {
            location_name: locInput.value.trim() || walk.name,
            country_code: cCode,
            state_code: sCode,
            protocol: proto,
            distance_km: distKm,
            duration_min: durMin,
            observers: obs,
            complete: comp
          });

          walk.ebird = pkg;
          return pkg;
        }

        function syncFormStates() {
          const isDE = countrySel.value === 'DE';
          stateSel.classList.toggle('hidden', !isDE);
          stateTxt.classList.toggle('hidden', isDE);

          const proto = protoSel.value;
          distInput.disabled = proto !== 'Traveling';
          durInput.disabled = proto === 'Incidental';
          if (proto === 'Incidental') {
            compCheck.checked = false;
            compCheck.disabled = true;
          } else {
            compCheck.disabled = false;
          }

          const km = Math.max(0, parseFloat(distInput.value) || 0);
          distLabel.textContent = `Strecke km (${(km * 0.621371).toFixed(2)} mi)`;
        }

        [locInput, countrySel, stateSel, stateTxt, protoSel, distInput, durInput, obsInput, compCheck].forEach(
          (ctrl) => {
            ctrl?.addEventListener('change', async () => {
              syncFormStates();
              collectAndRebuildPackage();
              state.currentWalk = await window.BirdyDB.saveWalk(walk);
              renderCurrentWalk(false);
            });
          }
        );

        distInput?.addEventListener('input', syncFormStates);

        async function markAsExportedAndPersist() {
          const latest = collectAndRebuildPackage();
          latest.exported_at = window.BirdyDB.formatLocalISO(new Date());
          walk.ebird = latest;
          state.currentWalk = await window.BirdyDB.saveWalk(walk);
          renderCurrentWalk(false);
        }

        sheet.querySelector('#btnResetEBirdFlag')?.addEventListener('click', async () => {
          if (walk.ebird) {
            walk.ebird.exported_at = null;
          }
          state.currentWalk = await window.BirdyDB.saveWalk(walk);
          renderCurrentWalk(false);
          closeModal();
          showSnackbar('eBird-Markierung zurückgesetzt.');
          showEBirdExportModal();
        });

        sheet.querySelector('#btnSaveEBirdFile')?.addEventListener('click', async () => {
          if (walk.ebird?.exported_at) {
            const ok = window.confirm(
              'Dieser Spaziergang ist bereits als „zu eBird exportiert“ markiert. Möchtest du die CSV-Datei wirklich erneut speichern?'
            );
            if (!ok) return;
          }
          const latest = collectAndRebuildPackage();
          state.currentWalk = await window.BirdyDB.saveWalk(walk);
          window.BirdyExportImport.downloadEBirdCSV(latest);
          fileSavedInThisSession = true;
          if (saveBtnLabel) {
            saveBtnLabel.textContent = '✓ 1. Datei gespeichert – jetzt Schritt 2 tippen';
          }
          showSnackbar('eBird-CSV gespeichert!');
        });

        sheet.querySelector('#btnShareEBirdSheet')?.addEventListener('click', async () => {
          if (walk.ebird?.exported_at) {
            const ok = window.confirm(
              'Dieser Spaziergang ist bereits als „zu eBird exportiert“ markiert. Datei wirklich erneut teilen?'
            );
            if (!ok) return;
          }
          const latest = collectAndRebuildPackage();
          state.currentWalk = await window.BirdyDB.saveWalk(walk);
          const res = await window.BirdyExportImport.shareEBirdCSV(latest);
          if (res.method !== 'aborted') {
            fileSavedInThisSession = true;
            if (saveBtnLabel) {
              saveBtnLabel.textContent = '✓ 1. Datei bereitgestellt';
            }
          }
        });

        sheet.querySelector('#btnMarkEBirdDoneOnly')?.addEventListener('click', async () => {
          await markAsExportedAndPersist();
          closeModal();
          showSnackbar('✓ Spaziergang als „zu eBird exportiert“ markiert!');
        });

        sheet.querySelector('#linkOpenEBirdWeb')?.addEventListener('click', async (e) => {
          if (walk.ebird?.exported_at) {
            const ok = window.confirm(
              'Achtung: Dieser Spaziergang wurde bereits zu eBird exportiert! Trotzdem eBird-Upload erneut öffnen?'
            );
            if (!ok) {
              e.preventDefault();
              return;
            }
          }

          const latest = collectAndRebuildPackage();
          if (!fileSavedInThisSession) {
            try {
              window.BirdyExportImport.downloadEBirdCSV(latest);
              fileSavedInThisSession = true;
            } catch (_) {
              // Link-Öffnung nicht blockieren
            }
          }

          await markAsExportedAndPersist();
          closeModal();
          showSnackbar('✓ Als zu eBird exportiert markiert!');
        });
      }
    );
  }

  function showBackupModal() {
    openModal(
      `
      <div class="sheet-header">
        <h3>Gesamt-Backup (FR-5.4)</h3>
        <button type="button" class="icon-btn" data-close-modal>✕</button>
      </div>
      <p style="margin:0;font-size:0.88rem;color:var(--text-secondary);">
        Sichere alle <strong>${state.walks.length} gespeicherten Spaziergänge</strong> in einer einzigen Datei oder stelle ein bestehendes Backup wieder her.
      </p>
      <div class="share-options-grid">
        <button type="button" class="share-option-btn" id="btnDoFullBackup">
          <span class="share-opt-icon">📤</span>
          <div>
            <div class="share-opt-title">Alle Spaziergänge sichern</div>
            <div class="share-opt-desc">Erzeugt eine vollständige .birdy.json-Sicherungsdatei.</div>
          </div>
        </button>

        <button type="button" class="share-option-btn" id="btnRestoreBackup">
          <span class="share-opt-icon">📥</span>
          <div>
            <div class="share-opt-title">Backup oder Spaziergang importieren</div>
            <div class="share-opt-desc">Liest eine .birdy.json-Datei ein (mit Duplikatschutz über UUID).</div>
          </div>
        </button>
      </div>
      `,
      (sheet) => {
        sheet.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);
        sheet.querySelector('#btnDoFullBackup')?.addEventListener('click', async () => {
          closeModal();
          if (!state.walks.length) {
            showSnackbar('Noch keine Spaziergänge zum Sichern vorhanden.');
            return;
          }
          const res = await window.BirdyExportImport.exportFullBackup(state.walks);
          if (res.method === 'download') showSnackbar('Gesamt-Backup heruntergeladen.');
        });
        sheet.querySelector('#btnRestoreBackup')?.addEventListener('click', () => {
          closeModal();
          el.fileImportInput.click();
        });
      }
    );
  }

  /**
   * Verarbeitet importierte Spaziergänge (Datei oder #import=... Link) inkl. UUID-Duplikaterkennung (FR-5.2)
   */
  async function processImportedPayload(parsed) {
    const existingWalks = await window.BirdyDB.getAllWalks();
    const existingIds = new Set(existingWalks.map((w) => w.id));

    if (parsed.kind === 'single' && parsed.walks.length === 1) {
      const incoming = parsed.walks[0];
      const isDuplicate = existingIds.has(incoming.id);
      const stats = window.BirdyDB.computeWalkStats(incoming);

      openModal(
        `
        <div class="sheet-header">
          <h3>${isDuplicate ? 'Spaziergang bereits vorhanden' : 'Spaziergang importieren'}</h3>
          <button type="button" class="icon-btn" data-close-modal>✕</button>
        </div>
        <div style="padding:12px;border-radius:14px;background:var(--bg-app);border:1.5px solid var(--border-color);">
          <div style="font-size:1.05rem;font-weight:800;">${escapeHtml(incoming.name)}</div>
          <div style="font-size:0.84rem;color:var(--text-secondary);margin-top:2px;">
            ${window.BirdyDB.formatGermanDate(incoming.date)} · ${stats.speciesCount} Arten · ${stats.totalBirds} Vögel
          </div>
        </div>
        ${
          isDuplicate
            ? `<div style="padding:10px 12px;border-radius:12px;background:var(--amber-bg);color:var(--amber-text);font-size:0.85rem;font-weight:700;">
                ⚠️ Duplikat erkannt (gleiche Spaziergangs-ID). Dieser Spaziergang befindet sich bereits in deiner App.
               </div>`
            : ''
        }
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn-secondary" data-close-modal>Abbrechen</button>
          <button type="button" class="btn-primary" id="btnConfirmImport">
            ${isDuplicate ? 'Aktualisieren' : 'Jetzt importieren'}
          </button>
        </div>
        `,
        (sheet) => {
          sheet.querySelectorAll('[data-close-modal]').forEach((b) =>
            b.addEventListener('click', closeModal)
          );
          sheet.querySelector('#btnConfirmImport')?.addEventListener('click', async () => {
            await window.BirdyDB.saveWalk(incoming);
            closeModal();
            await refreshWalksList();
            await openWalk(incoming.id, 'species');
            showSnackbar('Spaziergang erfolgreich importiert!');
          });
        }
      );
      return;
    }

    // Gesamt-Backup mit mehreren Spaziergängen
    let importedCount = 0;
    let skippedDuplicates = 0;
    for (const w of parsed.walks) {
      if (existingIds.has(w.id)) {
        skippedDuplicates++;
      } else {
        await window.BirdyDB.saveWalk(w);
        importedCount++;
      }
    }
    await refreshWalksList();
    showSnackbar(
      `Backup eingelesen: ${importedCount} neu importiert${
        skippedDuplicates ? `, ${skippedDuplicates} Duplikate übersprungen` : ''
      }.`,
      4000
    );
  }

  async function checkUrlHashImport() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#import=')) return;
    const token = hash.slice('#import='.length).trim();
    // Hash sofort bereinigen, damit ein Reload nicht erneut fragt
    history.replaceState(null, '', window.location.pathname + window.location.search);

    try {
      const parsed = await window.BirdyExportImport.decodeShareLinkToken(token);
      await processImportedPayload(parsed);
    } catch (err) {
      showSnackbar('Import-Link ungültig: ' + (err.message || 'Fehler'), 4000);
    }
  }

  // =========================================================================
  // HILFE & IPHONE-INSTALLATIONS-ANLEITUNG
  // =========================================================================

  function showHelpModal() {
    openModal(
      `
      <div class="sheet-header">
        <h3>Birdy Anleitung & Tipps</h3>
        <button type="button" class="icon-btn" data-close-modal>✕</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:12px;font-size:0.9rem;color:var(--text-primary);">
        <div style="padding:12px;border-radius:14px;background:var(--bg-app);border:1px solid var(--border-color);">
          <strong>🎙️ Beispiele für Sprachbefehle:</strong>
          <ul style="margin:6px 0 0;padding-left:18px;color:var(--text-secondary);">
            <li><em>„10 Graugänse gesehen“</em></li>
            <li><em>„Birdy, einen Kleiber“</em></li>
            <li><em>„zwei Rotkehlchen gehört“</em></li>
            <li><em>„ca. fünfzehn Stare“</em></li>
          </ul>
        </div>
        <div style="padding:12px;border-radius:14px;background:var(--bg-app);border:1px solid var(--border-color);">
          <strong>📱 Als App auf dem iPhone installieren:</strong>
          <ol style="margin:6px 0 0;padding-left:18px;color:var(--text-secondary);">
            <li>Diese Adresse in <strong>Safari</strong> auf dem iPhone öffnen.</li>
            <li>Unten auf das <strong>Teilen-Symbol</strong> tippen.</li>
            <li><strong>„Zum Home-Bildschirm“</strong> wählen → Fertig!</li>
          </ol>
        </div>
        <div style="padding:12px;border-radius:14px;background:var(--bg-app);border:1px solid var(--border-color);">
          <strong>🌲 Tipp ohne Mobilfunk im Wald:</strong>
          <div style="margin-top:4px;color:var(--text-secondary);">
            Alle 340 Vogel-Icons und deine Touren sind komplett offline auf dem iPhone gespeichert. Im Funkloch kannst du jederzeit <strong>„+ Art wählen“</strong> oder über <strong>„⌨️ Satz / Diktat“</strong> das Offline-Mikrofon der iPhone-Tastatur nutzen.
          </div>
        </div>
        <button type="button" class="btn-primary" data-close-modal>Verstanden</button>
        <div style="text-align:center;font-size:0.75rem;font-weight:700;color:var(--text-muted);">Birdy · V1.0-RC1 | 2026</div>
      </div>
      `,
      (sheet) => {
        sheet.querySelectorAll('[data-close-modal]').forEach((b) =>
          b.addEventListener('click', closeModal)
        );
      }
    );
  }

  // =========================================================================
  // EVENT-LISTENER & SERVICE-WORKER-REGISTRIERUNG
  // =========================================================================

  function bindEvents() {
    el.btnThemeToggle.addEventListener('click', () => {
      applyTheme(state.theme === 'night' ? 'day' : 'night');
    });

    el.btnHelpInfo.addEventListener('click', showHelpModal);
    el.btnNewWalk.addEventListener('click', showNewWalkModal);
    el.btnImportWalk.addEventListener('click', () => el.fileImportInput.click());
    el.btnBackupMenu.addEventListener('click', showBackupModal);

    el.fileImportInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      el.fileImportInput.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = window.BirdyExportImport.parseImportPayload(text);
        await processImportedPayload(parsed);
      } catch (err) {
        showSnackbar(err.message || 'Datei konnte nicht importiert werden.', 3800);
      }
    });

    el.walksListContainer.addEventListener('click', (e) => {
      const card = e.target.closest('[data-walk-id]');
      if (!card) return;
      openWalk(card.dataset.walkId);
    });

    el.btnBackHome.addEventListener('click', closeWalkToHome);
    el.btnShareWalk.addEventListener('click', showShareWalkModal);
    el.btnEditWalkMeta.addEventListener('click', showEditWalkMetaModal);
    el.btnEBirdWalk?.addEventListener('click', showEBirdExportModal);
    el.btnToggleWalkEnd.addEventListener('click', toggleWalkEnd);

    el.tabBtnEntries.addEventListener('click', () => switchTab('entries'));
    el.tabBtnSpecies.addEventListener('click', () => switchTab('species'));
    el.tabBtnMap.addEventListener('click', () => switchTab('map'));

    el.entriesListContainer.addEventListener('click', (e) => {
      const card = e.target.closest('[data-entry-id]');
      if (!card) return;
      showEditEntryModal(card.dataset.entryId);
    });

    el.btnMicRecord.addEventListener('click', () => {
      if (isIOS && isStandalonePWA) {
        dismissQuickConfirm();
        showQuickPhraseModal();
        return;
      }
      startWebSpeechRecording();
    });

    el.btnManualSpecies.addEventListener('click', () => {
      dismissQuickConfirm();
      showSpeciesPickerModal();
    });

    el.btnQuickPhrase.addEventListener('click', () => {
      dismissQuickConfirm();
      showQuickPhraseModal();
    });

    // Schließen von Bottom-Sheets durch Tipp auf abgedunkelten Hintergrund
    el.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === el.modalBackdrop) {
        closeModal();
      }
    });

    window.addEventListener('hashchange', checkUrlHashImport);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && state.recognizer?.shutdown) {
        state.recognizer.shutdown();
      }
    });
    window.addEventListener('pagehide', () => {
      if (state.recognizer?.shutdown) state.recognizer.shutdown();
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    navigator.serviceWorker.addEventListener('message', (event) => {
      const data = event.data;
      if (data && data.type === 'ICON_CACHE_PROGRESS') {
        if (data.done || data.cached >= data.total) {
          el.iconCacheStatus.textContent = `✓ ${data.total} Icons offline`;
        } else {
          el.iconCacheStatus.textContent = `Icons laden: ${data.cached}/${data.total}`;
        }
      }
    });

    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        if (reg.active) {
          reg.active.postMessage({ type: 'WARM_ICON_CACHE' });
        }
      })
      .catch(() => {});
  }

  async function init() {
    applyTheme(state.theme);
    bindEvents();
    initSpeechRecognizer();

    // FR-3.3: GPS sofort beim Öffnen der App im Hintergrund vorwärmen
    window.BirdyGPS.onStatusChange((snap) => {
      for (const [pill, txt] of [
        [el.homeGpsPill, el.homeGpsText],
        [el.walkGpsPill, el.walkGpsText]
      ]) {
        if (pill) pill.dataset.state = snap.status;
        if (txt) txt.textContent = snap.label;
      }
      if (state.mapInstance && state.activeTab === 'map') {
        state.mapInstance.setUserFix(snap.fix);
      }
    });
    window.BirdyGPS.startWarmup();

    await window.BirdyDB.init();
    await refreshWalksList();
    await checkUrlHashImport();
    registerServiceWorker();
  }

  init();
})();
