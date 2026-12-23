/**
 * BirdySpeech – Deutscher Sprach-Parser, Zahlwort-Erkennung, Kölner Phonetik & Web Speech API
 * Erfüllt FR-2.1 bis FR-2.5:
 * - Natürliche Kurzphrasen mit/ohne "Birdy" ("Birdy, 10 Graugänse gesehen", "einen Kleiber")
 * - Ziffern, deutsche Zahlwörter ("ein", "zwei", "fünfzehn", "einundzwanzig") & "ca."-Angaben
 * - Einzahl-/Mehrzahl-Abgleich + Kölner Phonetik + Fuzzy-Matching ("Kleider"/"Klaiber" -> "Kleiber", "Fitness" -> "Fitis")
 * - Unsicherheits-Erkennung mit Top-3-Vorschlägen zur 1-Tipp-Auswahl
 */
(function () {
  'use strict';

  const NUMBER_WORDS = {
    ein: 1,
    eine: 1,
    einen: 1,
    einem: 1,
    einer: 1,
    eins: 1,
    einzelner: 1,
    einzelne: 1,
    einzelnes: 1,
    zwei: 2,
    zwo: 2,
    paar: 2,
    drei: 3,
    vier: 4,
    fünf: 5,
    fuenf: 5,
    sechs: 6,
    sieben: 7,
    acht: 8,
    neun: 9,
    zehn: 10,
    elf: 11,
    zwölf: 12,
    zwoelf: 12,
    dutzend: 12,
    dreizehn: 13,
    vierzehn: 14,
    fünfzehn: 15,
    fuenfzehn: 15,
    sechzehn: 16,
    siebzehn: 17,
    achtzehn: 18,
    neunzehn: 19,
    zwanzig: 20,
    dreißig: 30,
    dreissig: 30,
    vierzig: 40,
    fünfzig: 50,
    fuenfzig: 50,
    sechzig: 60,
    siebzig: 70,
    achtzig: 80,
    neunzig: 90,
    hundert: 100,
    einhundert: 100,
    zweihundert: 200,
    dreihundert: 300,
    vierhundert: 400,
    fünfhundert: 500,
    fuenfhundert: 500
  };

  const APPROX_WORDS = new Set([
    'ca',
    'circa',
    'zirka',
    'etwa',
    'ungefähr',
    'ungefaehr',
    'rund',
    'knapp',
    'gut',
    'mindestens',
    'fast',
    'über',
    'ueber',
    'so',
    'mal',
    'x'
  ]);

  const SEEN_WORDS = new Set([
    'gesehen',
    'gesichtet',
    'beobachtet',
    'entdeckt',
    'sitzend',
    'sitzt',
    'sitzen',
    'fliegend',
    'fliegt',
    'fliegen',
    'überfliegend',
    'ueberfliegend',
    'schwimmend',
    'schwimmt',
    'schwimmen'
  ]);

  const HEARD_WORDS = new Set([
    'gehört',
    'gehoert',
    'rufend',
    'ruft',
    'rufen',
    'singend',
    'singt',
    'singen',
    'gesang',
    'ruf',
    'rufe',
    'klopfend',
    'trommelnd',
    'trommelt'
  ]);

  const FILLER_WORDS = new Set([
    'ich',
    'habe',
    'hab',
    'wir',
    'haben',
    'gerade',
    'eben',
    'jetzt',
    'hier',
    'dort',
    'da',
    'oben',
    'unten',
    'links',
    'rechts',
    'am',
    'im',
    'auf',
    'an',
    'in',
    'bei',
    'mit',
    'und',
    'noch',
    'wieder',
    'dem',
    'den',
    'der',
    'die',
    'das',
    'des',
    'baum',
    'wasser',
    'see',
    'stausee',
    'teich',
    'fluss',
    'ufer',
    'feld',
    'wald',
    'wiese',
    'himmel',
    'flug',
    'stück',
    'stueck',
    'exemplar',
    'exemplare',
    'individuen',
    'bis'
  ]);

  let indexedCatalog = null;

  function normalizeText(str) {
    return (str || '')
      .toLowerCase()
      .normalize('NFC')
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9\s-]/g, ' ')
      .replace(/-/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function collapseKey(str) {
    return normalizeText(str).replace(/\s+/g, '');
  }

  /**
   * Kölner Phonetik für deutsche Aussprache-Ähnlichkeit
   */
  function colognePhonetics(text) {
    const s = normalizeText(text)
      .replace(/ae/g, 'a')
      .replace(/oe/g, 'o')
      .replace(/ue/g, 'u')
      .replace(/ph/g, 'f')
      .replace(/[^a-z]/g, '');

    if (!s) return '';
    const codes = [];
    const n = s.length;

    for (let i = 0; i < n; i++) {
      const ch = s[i];
      const prev = i > 0 ? s[i - 1] : '';
      const next = i + 1 < n ? s[i + 1] : '';
      let code = '';

      if ('aeioujy'.includes(ch)) {
        code = '0';
      } else if (ch === 'h') {
        code = '';
      } else if (ch === 'b') {
        code = '1';
      } else if (ch === 'p') {
        code = next === 'h' ? '3' : '1';
      } else if (ch === 'd' || ch === 't') {
        code = 'csz'.includes(next) ? '8' : '2';
      } else if ('fvw'.includes(ch)) {
        code = '3';
      } else if ('gkq'.includes(ch)) {
        code = '4';
      } else if (ch === 'c') {
        if (i === 0) {
          code = 'ahkloqrux'.includes(next) ? '4' : '8';
        } else if ('sz'.includes(prev)) {
          code = '8';
        } else {
          code = 'ahkoqux'.includes(next) ? '4' : '8';
        }
      } else if (ch === 'x') {
        code = 'ckq'.includes(prev) ? '8' : '48';
      } else if (ch === 'l') {
        code = '5';
      } else if (ch === 'm' || ch === 'n') {
        code = '6';
      } else if (ch === 'r') {
        code = '7';
      } else if (ch === 's' || ch === 'z') {
        code = '8';
      }

      for (const c of code) {
        if (codes.length === 0 || codes[codes.length - 1] !== c) {
          codes.push(c);
        }
      }
    }

    if (!codes.length) return '';
    const compact = [codes[0]];
    for (let i = 1; i < codes.length; i++) {
      if (codes[i] !== '0' && codes[i] !== compact[compact.length - 1]) {
        compact.push(codes[i]);
      }
    }
    return compact.join('');
  }

  /**
   * Damerau-Levenshtein-Ähnlichkeit [0..1]
   */
  function stringSimilarity(a, b) {
    if (a === b) return 1;
    const la = a.length;
    const lb = b.length;
    if (!la || !lb) return 0;
    if (Math.abs(la - lb) > Math.max(la, lb) * 0.6) return 0;

    const dp = Array.from({ length: la + 1 }, () => new Uint16Array(lb + 1));
    for (let i = 0; i <= la; i++) dp[i][0] = i;
    for (let j = 0; j <= lb; j++) dp[0][j] = j;

    for (let i = 1; i <= la; i++) {
      for (let j = 1; j <= lb; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          val = Math.min(val, dp[i - 2][j - 2] + 1);
        }
        dp[i][j] = val;
      }
    }

    return 1 - dp[la][lb] / Math.max(la, lb);
  }

  /**
   * Erkennt zusammengesetzte deutsche Zahlwörter wie "einundzwanzig" (21), "fünfunddreißig" (35), "hundertzwanzig" (120)
   */
  function parseGermanNumberToken(token) {
    if (!token) return null;
    const clean = token
      .toLowerCase()
      .replace(/^(\d+)x$/, '$1')
      .replace(/[.,]/g, '');

    if (/^\d+$/.test(clean)) {
      const n = parseInt(clean, 10);
      return n > 0 && n <= 50000 ? n : null;
    }

    if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, clean)) {
      return NUMBER_WORDS[clean];
    }

    const norm = clean
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss');

    if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, norm)) {
      return NUMBER_WORDS[norm];
    }

    // z. B. "einundzwanzig", "fuenfunddreissig"
    const compoundMatch = norm.match(
      /^(ein|zwei|drei|vier|fuenf|sechs|sieben|acht|neun)und(zwanzig|dreissig|vierzig|fuenfzig|sechzig|siebzig|achtzig|neunzig)$/
    );
    if (compoundMatch) {
      const ones = NUMBER_WORDS[compoundMatch[1]] || 0;
      const tens = NUMBER_WORDS[compoundMatch[2]] || 0;
      return ones + tens;
    }

    // z. B. "hundertfuenfzig", "zweihundertzwanzig"
    const hundredMatch = norm.match(/^(ein|zwei|drei|vier|fuenf)?hundert(.*)$/);
    if (hundredMatch) {
      const mult = hundredMatch[1] ? NUMBER_WORDS[hundredMatch[1]] || 1 : 1;
      const rest = hundredMatch[2] ? parseGermanNumberToken(hundredMatch[2]) || 0 : 0;
      return mult * 100 + rest;
    }

    return null;
  }

  function ensureIndex() {
    if (indexedCatalog) return indexedCatalog;
    const raw = Array.isArray(window.BIRDY_CATALOG) ? window.BIRDY_CATALOG : [];
    indexedCatalog = raw.map((item) => {
      const canonicalKey = collapseKey(item.species_de);
      const aliasEntries = (item.aliases || []).map((a) => ({
        raw: a,
        key: collapseKey(a),
        phonetic: colognePhonetics(a)
      }));
      const allTerms = [
        { raw: item.species_de, key: canonicalKey, phonetic: colognePhonetics(item.species_de), isPrimary: true },
        ...aliasEntries.map((x) => ({ ...x, isPrimary: false }))
      ];
      return {
        ...item,
        canonicalKey,
        allTerms
      };
    });
    return indexedCatalog;
  }

  function findSpeciesByName(speciesDe) {
    const list = ensureIndex();
    const key = collapseKey(speciesDe);
    return list.find((s) => s.canonicalKey === key) || null;
  }

  /**
   * Bewertet eine bereinigte Artnamen-Phrase gegen alle 328 Arten.
   */
  function matchSpecies(queryPhrase) {
    const catalog = ensureIndex();
    const qNorm = normalizeText(queryPhrase);
    const qKey = qNorm.replace(/\s+/g, '');
    if (!qKey) {
      return { best: null, candidates: [], confidence: 0, isAmbiguous: true };
    }

    // Zusätzlich Adjektiv-Kompositum bilden: "graue gänse" -> "graugaense", "kleiner specht" -> "kleinspecht"
    const words = qNorm.split(' ').filter(Boolean);
    let stemCompoundKey = '';
    if (words.length === 2 && words[0].length >= 4) {
      const stem = words[0].replace(/(er|es|en|em|e)$/, '');
      if (stem.length >= 3) {
        stemCompoundKey = stem + words[1];
      }
    }

    const qPhon = colognePhonetics(qNorm);
    const qStemPhon = stemCompoundKey ? colognePhonetics(stemCompoundKey) : '';

    const scored = [];

    for (const sp of catalog) {
      let bestScore = 0;

      for (const term of sp.allTerms) {
        if (!term.key) continue;
        let score = 0;

        if (term.key === qKey) {
          // Exakter Treffer (Hauptname minimal höher als generisches Synonym wie "Ente" -> Stockente)
          const isGenericAlias =
            !term.isPrimary && term.key.length <= 5 && sp.canonicalKey.length >= term.key.length + 4;
          score = term.isPrimary ? 1.0 : isGenericAlias ? 0.91 : 0.985;
        } else if (stemCompoundKey && term.key === stemCompoundKey) {
          score = term.isPrimary ? 0.97 : 0.95;
        } else if (
          words.length > 1 &&
          words.some((w) => w.length >= 4 && w === term.key)
        ) {
          score = term.isPrimary ? 0.94 : 0.91;
        } else {
          const charSim = Math.max(
            stringSimilarity(qKey, term.key),
            stemCompoundKey ? stringSimilarity(stemCompoundKey, term.key) : 0
          );

          let phonSim = 0;
          if (qPhon && term.phonetic) {
            phonSim = stringSimilarity(qPhon, term.phonetic);
          }
          if (qStemPhon && term.phonetic) {
            phonSim = Math.max(phonSim, stringSimilarity(qStemPhon, term.phonetic));
          }

          // Teilwort-Bonus (z. B. "rotschwanz" in "hausrotschwanz" / "gartenrotschwanz")
          let suffixBonus = 0;
          if (qKey.length >= 5 && term.key.endsWith(qKey)) {
            suffixBonus = 0.79;
          } else if (qKey.length >= 4 && term.key.startsWith(qKey)) {
            suffixBonus = 0.77;
          }

          // Phonetisch identisch (z. B. Klaiber == Kleiber == 4517) + hohe Buchstabenähnlichkeit
          if (phonSim === 1 && charSim >= 0.7) {
            score = 0.92 + charSim * 0.05;
          } else {
            score = Math.max(suffixBonus, charSim * 0.64 + phonSim * 0.36);
          }
        }

        if (score > bestScore) {
          bestScore = score;
        }
      }

      // Minimaler Tie-Breaker für häufige heimische Arten bei Gleichstand
      if (bestScore > 0.4 && sp.common_rank < 100) {
        bestScore += (100 - sp.common_rank) * 0.00008;
      }

      if (bestScore >= 0.45) {
        scored.push({
          species_de: sp.species_de,
          icon: sp.icon,
          status: sp.status,
          season: sp.season,
          score: Math.min(1, bestScore)
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const topCandidates = scored.slice(0, 3);
    const best = topCandidates[0] || null;
    const second = topCandidates[1] || null;

    if (!best) {
      return { best: null, candidates: [], confidence: 0, isAmbiguous: true };
    }

    const closeRunnerUp = second && best.score < 0.97 && best.score - second.score < 0.055;
    const isAmbiguous = best.score < 0.82 || Boolean(closeRunnerUp);

    return {
      best,
      candidates: topCandidates,
      confidence: Number(best.score.toFixed(3)),
      isAmbiguous
    };
  }

  /**
   * Zerlegt einen gesprochenen Satz wie:
   * - "Birdy, 10 Graugänse gesehen"
   * - "einen Kleiber"
   * - "ca. fünfzehn Rotkehlchen gehört"
   */
  function parseTranscript(rawTranscript) {
    const raw = (rawTranscript || '').trim();
    if (!raw) {
      return {
        raw_transcript: '',
        cleaned_query: '',
        count: 1,
        observation_type: 'unbestimmt',
        species_de: null,
        icon: 'Unbekannt.png',
        confidence: 0,
        isAmbiguous: true,
        candidates: []
      };
    }

    // 1. Optionales Aktivierungswort "Birdy" am Anfang entfernen (FR-2.2)
    let working = raw.replace(
      /^(?:hey\s+|hallo\s+|ok\s+)?(?:birdy|birdi|bördi|bördy|berdy|burdy)[\s,.:;-]*/i,
      ''
    );

    const rawTokens = working
      .replace(/[,.;:!?()"]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    let count = null;
    let sawSeen = false;
    let sawHeard = false;
    const speciesTokens = [];

    for (let i = 0; i < rawTokens.length; i++) {
      const tok = rawTokens[i];
      const lower = tok.toLowerCase();

      if (SEEN_WORDS.has(lower)) {
        sawSeen = true;
        continue;
      }
      if (HEARD_WORDS.has(lower)) {
        sawHeard = true;
        continue;
      }
      if (APPROX_WORDS.has(lower)) {
        continue;
      }

      // Erste erkannte Zahl im Satz als Anzahl übernehmen ("zwei", "10", "ein Paar", "einundzwanzig")
      if (count === null) {
        const numVal = parseGermanNumberToken(lower);
        if (numVal !== null) {
          let totalNum = numVal;
          if (numVal === 1 && i + 1 < rawTokens.length) {
            const nextLower = rawTokens[i + 1].toLowerCase();
            if (nextLower === 'paar') {
              totalNum = 2;
              i++;
            } else if (nextLower === 'dutzend') {
              totalNum = 12;
              i++;
            }
          } else if (numVal >= 100 && i + 1 < rawTokens.length) {
            const nextNum = parseGermanNumberToken(rawTokens[i + 1].toLowerCase());
            if (nextNum !== null && nextNum < 100) {
              totalNum += nextNum;
              i++;
            }
          }
          count = totalNum;
          continue;
        }
      }

      if (FILLER_WORDS.has(lower)) {
        continue;
      }

      speciesTokens.push(tok);
    }

    // "Vogel" / "Vögel" am Ende nur entfernen, wenn davor schon ein Artwort steht (nicht bei "unbekannter Vogel")
    if (
      speciesTokens.length >= 2 &&
      /^(vogel|vögel|voegel)$/i.test(speciesTokens[speciesTokens.length - 1]) &&
      !/^unbekannt/i.test(speciesTokens[0])
    ) {
      speciesTokens.pop();
    }

    const observationType = sawSeen ? 'gesehen' : sawHeard ? 'gehört' : 'unbestimmt';
    const finalCount = count !== null && count >= 1 ? count : 1;
    const cleanedQuery = speciesTokens.join(' ').trim();

    const match = matchSpecies(cleanedQuery);

    return {
      raw_transcript: raw,
      cleaned_query: cleanedQuery,
      count: finalCount,
      observation_type: observationType,
      species_de: match.best ? match.best.species_de : null,
      icon: match.best ? match.best.icon : 'Unbekannt.png',
      confidence: match.confidence,
      isAmbiguous: match.isAmbiguous,
      candidates: match.candidates
    };
  }

  /**
   * Schnelle Textsuche für die manuelle Artenauswahl (FR-2.5)
   */
  function searchCatalog(query, limit = 40) {
    const catalog = ensureIndex();
    const q = (query || '').trim();
    if (!q) {
      // Ohne Suchbegriff: Häufigste heimische Arten zuerst, danach alphabetisch
      return [...catalog]
        .sort((a, b) => {
          if (a.common_rank !== b.common_rank) return a.common_rank - b.common_rank;
          return a.species_de.localeCompare(b.species_de, 'de');
        })
        .slice(0, limit);
    }

    const qNorm = normalizeText(q);
    const qKey = qNorm.replace(/\s+/g, '');
    const qPhon = colognePhonetics(qNorm);

    const results = [];
    for (const sp of catalog) {
      let score = 0;
      if (sp.canonicalKey === qKey) {
        score = 100;
      } else if (sp.canonicalKey.startsWith(qKey)) {
        score = 90;
      } else if (sp.canonicalKey.includes(qKey)) {
        score = 80;
      } else if (sp.allTerms.some((t) => t.key.includes(qKey))) {
        score = 72;
      } else if (qKey.length >= 3) {
        const sim = Math.max(
          stringSimilarity(qKey, sp.canonicalKey),
          qPhon && sp.allTerms[0]?.phonetic ? stringSimilarity(qPhon, sp.allTerms[0].phonetic) * 0.9 : 0
        );
        if (sim >= 0.58) score = sim * 60;
      }

      if (score > 0) {
        results.push({ sp, score });
      }
    }

    results.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.sp.species_de.localeCompare(b.sp.species_de, 'de');
    });

    return results.slice(0, limit).map((r) => r.sp);
  }

  /**
   * iOS-Safari- & Standalone-PWA-kompatibler Web Speech API Controller (FR-2.1)
   *
   * Ursache aus Feld-Diagnose [#2 call@0.0 > start@0.0 > audio@0.0 > userstop@6.3]:
   * Auf iOS WebKit startet ein 2. recognition.start() zwar mit onstart+onaudiostart,
   * liefert aber keinerlei Ton (kein sound/speech/result) mehr an SFSpeechRecognizer.
   *
   * Lösung (V1.1.4): Auf iOS läuft EINE einzige continuous-Session während des
   * geöffneten Spaziergangs weiter. Zwischen zwei Beobachtungen werden Ergebnisse
   * einfach über den Index-Marker (baseResultIndex) ignoriert, ohne start() erneut
   * aufzurufen. Beim Verlassen des Spaziergangs oder im Hintergrund gibt shutdown()
   * das Mikrofon sauber frei.
   */
  function createRecognizer(callbacks = {}) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      return {
        supported: false,
        isListening: () => false,
        start: () => callbacks.onError?.('unsupported', 'Browser-Spracherkennung auf diesem Gerät nicht verfügbar.'),
        stop: () => {},
        shutdown: () => {}
      };
    }

    const isIOS =
      /iP(hone|ad|od)/.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    let recognition = null; // Singleton
    let engineRunning = false; // true zwischen onstart und onend
    let wantListening = false; // true während aktiver Nutzer-Aufnahme (Button rot)
    let sessionId = 0;
    let latestTranscript = '';
    let delivered = true;
    let silenceTimer = null;
    let watchdogTimer = null;
    let resultsCount = 0; // Gesamtzahl bisheriger WebKit-Result-Slots in der laufenden Session
    let baseResultIndex = 0; // Ab diesem Slot gehören Ergebnisse zum aktuellen Turn
    let trace = [];
    let traceStart = 0;
    let turnCount = 0;

    function log(evt) {
      const t = ((Date.now() - traceStart) / 1000).toFixed(1);
      trace.push(`${evt}@${t}`);
      if (trace.length > 14) trace.shift();
    }

    function traceText() {
      return `[#${turnCount} ${trace.join(' > ')}]`;
    }

    function clearTimers() {
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
      if (watchdogTimer) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    }

    function deliver(kind, code, msg) {
      if (delivered) return;
      delivered = true;
      wantListening = false;
      baseResultIndex = resultsCount;
      clearTimers();

      if (kind === 'result') {
        callbacks.onFinalResult?.(latestTranscript.trim());
      } else if (kind === 'error') {
        callbacks.onError?.(code, `${msg} ${traceText()}`);
      } else {
        callbacks.onError?.('no-speech', `Keine Sprache erkannt – bitte erneut antippen. ${traceText()}`);
      }
      callbacks.onEnd?.();
    }

    function finishTurn(forceStopEngine = false) {
      if (latestTranscript.trim()) {
        deliver('result');
      } else {
        deliver('empty');
      }
      // Auf iOS bleibt die continuous-Session während des Spaziergangs offen,
      // damit der 2., 3., ... Tipp ohne neues start() sofort weiter funktioniert.
      if ((forceStopEngine || !isIOS) && engineRunning) {
        try {
          recognition.stop();
        } catch (_) {}
      }
    }

    function ensureInstance() {
      if (recognition) return recognition;

      const inst = new SpeechRecognition();
      inst.lang = 'de-DE';
      inst.continuous = isIOS;
      inst.interimResults = true;
      inst.maxAlternatives = 1;

      inst.onstart = () => {
        engineRunning = true;
        resultsCount = 0;
        baseResultIndex = 0;
        log('start');
        if (wantListening) callbacks.onStart?.();
      };
      inst.onaudiostart = () => log('audio');
      inst.onsoundstart = () => log('sound');
      inst.onspeechstart = () => log('speech');
      inst.onspeechend = () => log('speechend');
      inst.onaudioend = () => log('audioend');

      inst.onresult = (event) => {
        const total = event.results.length;
        resultsCount = total;

        // Ergebnisse in der Pause zwischen zwei Beobachtungen ignorieren
        if (!wantListening || delivered) {
          baseResultIndex = total;
          return;
        }

        if (watchdogTimer) {
          clearTimeout(watchdogTimer);
          watchdogTimer = null;
        }

        const startIdx = Math.max(baseResultIndex, event.resultIndex || 0);
        let interim = '';
        let finalStr = '';
        for (let i = startIdx; i < total; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || '';
          if (res.isFinal) finalStr += text;
          else interim += text;
        }

        log(`res:${startIdx}/${total}:${finalStr.trim() ? 'F' : interim.trim() ? 'I' : '-'}`);

        if (finalStr.trim()) {
          latestTranscript = finalStr.trim();
          callbacks.onInterim?.(latestTranscript);
          finishTurn(false);
        } else if (interim.trim()) {
          latestTranscript = interim.trim();
          callbacks.onInterim?.(latestTranscript);
          if (silenceTimer) clearTimeout(silenceTimer);
          const mySession = sessionId;
          silenceTimer = setTimeout(() => {
            if (mySession === sessionId) finishTurn(false);
          }, 1500);
        }
      };

      inst.onerror = (event) => {
        const code = event?.error || 'unknown';
        log(`err:${code}`);

        // In der Pause auftretende "no-speech"-Fehler in continuous-Session still ignorieren
        if (!wantListening || delivered) return;

        if (latestTranscript.trim()) {
          deliver('result');
          return;
        }

        let msg = `Spracheingabe fehlgeschlagen (${code}) – bitte erneut antippen.`;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          msg = 'Mikrofon-/Spracherkennungs-Zugriff nicht erlaubt.';
          // Defekte/blockierte WebKit-Instanz verwerfen, damit ein späterer manueller Versuch frisch startet
          recognition = null;
          engineRunning = false;
        } else if (code === 'network') {
          msg = 'Keine Verbindung für Web-Spracherkennung – nutze Tastatur-Diktat oder Artenliste.';
        } else if (code === 'no-speech') {
          msg = 'Keine Sprache erkannt – bitte erneut antippen.';
        }
        deliver('error', code, msg);
      };

      inst.onend = () => {
        engineRunning = false;
        resultsCount = 0;
        baseResultIndex = 0;
        log('end');
        if (wantListening && !delivered) {
          if (latestTranscript.trim()) deliver('result');
          else deliver('empty');
        }
      };

      recognition = inst;
      return inst;
    }

    function start() {
      if (wantListening) {
        stop();
        return;
      }

      const inst = ensureInstance();
      sessionId += 1;
      turnCount += 1;
      latestTranscript = '';
      delivered = false;
      wantListening = true;
      baseResultIndex = resultsCount;
      trace = [];
      traceStart = Date.now();
      clearTimers();

      // Sicherheits-Timeout: nach 8 s ohne Ergebnis Aufnahme beenden
      const mySession = sessionId;
      watchdogTimer = setTimeout(() => {
        if (mySession !== sessionId || delivered) return;
        log('timeout');
        finishTurn(false);
      }, 8000);

      // Auf iOS: Laufende continuous-Session sofort wiederverwenden (kein zweites start()!)
      if (isIOS && engineRunning) {
        log(`reuse:${baseResultIndex}`);
        callbacks.onStart?.();
        return;
      }

      if (engineRunning) {
        log('busy');
        deliver('error', 'busy', 'Mikrofon beendet gerade die letzte Aufnahme – bitte gleich noch einmal tippen.');
        return;
      }

      try {
        inst.start();
        log('call');
      } catch (err) {
        log(`throw:${err?.name || 'Err'}`);
        deliver('error', 'start-exception', 'Mikrofon konnte nicht gestartet werden – bitte erneut antippen.');
      }
    }

    function stop() {
      if (!wantListening) return;
      log('userstop');
      finishTurn(false);
    }

    function shutdown() {
      clearTimers();
      wantListening = false;
      delivered = true;
      if (recognition && engineRunning) {
        try {
          recognition.stop();
        } catch (_) {}
      }
      callbacks.onEnd?.();
    }

    return {
      supported: true,
      isListening: () => wantListening,
      start,
      stop,
      shutdown
    };
  }

  window.BirdySpeech = {
    normalizeText,
    colognePhonetics,
    parseTranscript,
    matchSpecies,
    searchCatalog,
    findSpeciesByName,
    createRecognizer
  };
})();
