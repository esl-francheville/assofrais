import React, { useState, useEffect, useMemo, useRef, useCallback, Component } from 'react';
import {
  Plus, Receipt, Car, Camera, Image as ImageIcon, Sparkles, CheckCircle2,
  XCircle, CreditCard, FileSpreadsheet, Copy, Check, Settings, User,
  LayoutDashboard, Search, ZoomIn, ZoomOut, RotateCw, RotateCcw, AlertTriangle,
  Wifi, WifiOff, Trash2, Edit3, ChevronRight, ChevronLeft, X, RefreshCw,
  Database, Building2, LogOut, Mail, Lock, Eye, EyeOff, KeyRound
} from 'lucide-react';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  signOut
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  query,
  where
} from 'firebase/firestore';

// ============================================================================
// 1. INITIALISATION FIREBASE SÉCURISÉE (VARIABLES .ENV / GITHUB SECRETS OU CANVAS)
// ============================================================================
let firebaseApp = null;
let auth = null;
let db = null;
let firebaseEnabled = false;

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
const isCanvasRuntime = typeof __firebase_config !== 'undefined' && Boolean(__firebase_config);
const appId =
  (typeof __app_id !== 'undefined' && __app_id) ||
  env.VITE_APP_ID ||
  'assofrais-app';

const TREASURER_EMAILS = String(env.VITE_TREASURER_EMAILS || '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

try {
  let resolvedConfig = null;
  if (isCanvasRuntime) {
    resolvedConfig =
      typeof __firebase_config === 'string' ? JSON.parse(__firebase_config) : __firebase_config;
  } else if (env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID) {
    resolvedConfig = {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID
    };
  }

  if (resolvedConfig && resolvedConfig.apiKey) {
    firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(resolvedConfig);
    auth = getAuth(firebaseApp);
    db = getFirestore(firebaseApp);
    firebaseEnabled = true;
  }
} catch (err) {
  console.warn('Firebase non configuré, bascule en mode autonome en mémoire.', err);
  firebaseEnabled = false;
}

const requiresUserLogin = firebaseEnabled && !isCanvasRuntime;

const getExpensesCol = () => collection(db, 'artifacts', appId, 'public', 'data', 'expenses');
const getMembersCol = () => collection(db, 'artifacts', appId, 'public', 'data', 'members');
const getSettingsDoc = () => doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'config');

const translateAuthError = (err) => {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Adresse e-mail ou mot de passe incorrect.';
    case 'auth/email-already-in-use':
      return 'Un compte existe déjà avec cette adresse e-mail.';
    case 'auth/weak-password':
      return 'Le mot de passe doit contenir au moins 6 caractères.';
    case 'auth/invalid-email':
      return 'Adresse e-mail invalide.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Réessayez dans quelques minutes.';
    case 'auth/popup-closed-by-user':
      return 'Fenêtre de connexion Google fermée avant la fin.';
    case 'auth/unauthorized-domain':
      return 'Ce domaine doit être ajouté dans Firebase Console > Authentication > Domaines autorisés.';
    case 'auth/network-request-failed':
      return 'Connexion réseau impossible. Vérifiez votre accès internet.';
    default:
      return err?.message || 'Connexion impossible. Réessayez.';
  }
};

// ============================================================================
// 2. CONSTANTES, BARÈMES & GÉNÉRATEUR DE TICKETS DÉMO
// ============================================================================
const DEFAULT_SETTINGS = {
  associationName: 'Mon Association',
  categories: [
    'Repas',
    'Transport',
    'Hébergement',
    'Fournitures',
    'Matériel',
    'Événement',
    'Divers'
  ],
  projects: [
    'Fonctionnement',
    'Assemblée Générale',
    'Tournoi annuel',
    'Déplacements',
    'Événement annuel'
  ],
  ikRates: {
    '3': 0.529,
    '4': 0.606,
    '5': 0.636,
    '6': 0.665,
    '7': 0.697
  },
  openRouterApiKey: ''
};

const STATUS_CONFIG = {
  soumise: {
    label: 'À valider',
    shortLabel: 'Soumise',
    bg: 'bg-[#FEF6E7]',
    text: 'text-[#8A4B08]',
    border: 'border-[#F5D8A8]',
    dot: 'bg-[#D98218]'
  },
  validee: {
    label: 'Validée',
    shortLabel: 'Validée',
    bg: 'bg-[#EFF6FF]',
    text: 'text-[#1D4ED8]',
    border: 'border-[#BFDBFE]',
    dot: 'bg-[#2563EB]'
  },
  remboursee: {
    label: 'Remboursée',
    shortLabel: 'Remboursée',
    bg: 'bg-[#E9F3F0]',
    text: 'text-[#0F5C4D]',
    border: 'border-[#B8DDD3]',
    dot: 'bg-[#108A72]'
  },
  refusee: {
    label: 'Refusée',
    shortLabel: 'Refusée',
    bg: 'bg-[#FEF2F2]',
    text: 'text-[#B42318]',
    border: 'border-[#FECACA]',
    dot: 'bg-[#DC2626]'
  }
};

const QUICK_REJECTION_REASONS = [
  'Justificatif illisible ou tronqué',
  'Facture détaillée requise (ticket CB insuffisant)',
  'Montant saisi différent du justificatif',
  'Dépense hors périmètre de l’association'
];

/**
 * Génère une image SVG encodée en Data URL représentant un ticket de caisse réaliste
 * pour les données de démonstration (aucune URL externe requise).
 */
const escapeXml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const generateDemoReceiptSvg = (merchant, dateFR, amountStr, items) => {
  const safeMerchant = escapeXml(merchant);
  const safeDate = escapeXml(dateFR);
  const safeAmount = escapeXml(amountStr);
  const lines = items
    .map(
      (item, i) =>
        `<text x="24" y="${132 + i * 26}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12.5" fill="#334155">${escapeXml(item.label)}</text>
         <text x="276" y="${132 + i * 26}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12.5" font-weight="600" fill="#121714">${escapeXml(item.price)}</text>`
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="360" viewBox="0 0 300 360">
    <rect width="300" height="360" rx="10" fill="#FDFDFB" stroke="#D5DBD7" stroke-width="1.5"/>
    <rect x="0" y="0" width="300" height="64" rx="10" fill="#121714"/>
    <rect x="0" y="54" width="300" height="10" fill="#121714"/>
    <text x="150" y="34" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-weight="700" font-size="15" letter-spacing="0.4" fill="#FFFFFF">${safeMerchant}</text>
    <text x="150" y="52" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#A3B1AA">FACTURE CB · ${safeDate}</text>
    <text x="24" y="92" font-family="ui-monospace, monospace" font-size="10" fill="#717E77">DÉSIGNATION</text>
    <text x="276" y="92" text-anchor="end" font-family="ui-monospace, monospace" font-size="10" fill="#717E77">TTC</text>
    <line x1="24" y1="102" x2="276" y2="102" stroke="#D5DBD7" stroke-dasharray="3 3"/>
    ${lines}
    <line x1="24" y1="238" x2="276" y2="238" stroke="#121714" stroke-width="1.25"/>
    <text x="24" y="268" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-weight="700" font-size="14" fill="#121714">TOTAL TTC</text>
    <text x="276" y="268" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-weight="700" font-size="18" fill="#0F5C4D">${safeAmount}</text>
    <text x="150" y="312" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#4B5751">PAIEMENT CARTE BANCAIRE ACCEPTÉ</text>
    <text x="150" y="332" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9.5" fill="#717E77">TVA INCLUSE · MERCI DE VOTRE VISITE</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

// ============================================================================
// 3. UTILITAIRES (FORMATAGE, COMPRESSION IMAGE, GEMINI OCR, EXPORTS)
// ============================================================================
const formatEuro = (val) => {
  const num = Number(val) || 0;
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(num);
};

const formatEuroPlain = (val) => {
  const num = Number(val) || 0;
  return num.toFixed(2).replace('.', ',');
};

const formatDateFR = (iso) => {
  if (!iso) return '—';
  const parts = String(iso).split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
};

const todayISO = () => new Date().toISOString().split('T')[0];

const formatIBAN = (raw) => {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 34);
  return clean.replace(/(.{4})/g, '$1 ').trim();
};

const getIbanStatus = (iban) => {
  const clean = String(iban || '').replace(/\s/g, '');
  if (!clean) return 'empty';
  if (clean.startsWith('FR')) return clean.length === 27 ? 'valid' : 'incomplete';
  return clean.length >= 15 && clean.length <= 34 ? 'valid' : 'incomplete';
};

const getInitials = (name) => {
  const parts = String(name || 'M').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const generateId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
};

const rubberband = (overshoot, dimension = 320, constant = 0.55) => {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
};

/**
 * Compression côté client via HTML5 Canvas (max 1200px, JPEG 0.72)
 * Garantit un base64 léger (< 250 Ko) pour éviter tout crash mobile ou limite Firestore 1 Mo.
 */
const compressImageFile = (file) => {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('Aucun fichier sélectionné.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format image non pris en charge (utilisez JPG ou PNG).'));
      img.onload = () => {
        try {
          const MAX_DIM = 1200;
          let { width, height } = img;
          if (width > MAX_DIM || height > MAX_DIM) {
            if (width >= height) {
              height = Math.round((height * MAX_DIM) / width);
              width = MAX_DIM;
            } else {
              width = Math.round((width * MAX_DIM) / height);
              height = MAX_DIM;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          let dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          if (dataUrl.length > 330000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.55);
          }
          resolve(dataUrl);
        } catch {
          reject(new Error('La compression de la photo a échoué.'));
        }
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
};

/**
 * Pré-traitement léger d'image pour améliorer la lisibilité OCR des tickets thermiques
 * (conversion niveaux de gris + renforcement de contraste)
 */
const enhanceReceiptForOcr = (dataUrl) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imageData.data;
        const contrast = 1.35;
        const intercept = 128 * (1 - contrast);
        for (let i = 0; i < d.length; i += 4) {
          const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const boosted = Math.max(0, Math.min(255, gray * contrast + intercept));
          d[i] = d[i + 1] = d[i + 2] = boosted;
        }
        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.src = dataUrl;
  });

/**
 * Parseur multilingue (FR / EN / DE) pour tickets de caisse & factures (secours OCR local)
 */
const parseReceiptTextMultilingual = (rawText, categories = []) => {
  const text = String(rawText || '').replace(/\r/g, '\n');
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 2);

  // 1. Extraction de la date (FR / EN / DE)
  let date = '';
  const dmyMatch = text.match(/\b([0-3]?\d)[/.\-]([0-1]?\d)[/.\-](20\d{2}|\d{2})\b/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      date = `${yyyy}-${mm}-${dd}`;
    }
  }
  if (!date) {
    const isoMatch = text.match(/\b(20\d{2})[/.\-]([0-1]\d)[/.\-]([0-3]\d)\b/);
    if (isoMatch) date = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  if (!date) {
    const months = {
      jan: '01', janv: '01', janvier: '01', january: '01', januar: '01',
      feb: '02', fev: '02', fevr: '02', fevrier: '02', february: '02', februar: '02',
      mar: '03', mars: '03', march: '03', marz: '03',
      apr: '04', avr: '04', avril: '04', april: '04',
      may: '05', mai: '05',
      jun: '06', juin: '06', june: '06', juni: '06',
      jul: '07', juil: '07', juillet: '07', july: '07', juli: '07',
      aug: '08', aout: '08', august: '08',
      sep: '09', sept: '09', septembre: '09', september: '09',
      oct: '10', okt: '10', octobre: '10', october: '10', oktober: '10',
      nov: '11', novembre: '11', november: '11',
      dec: '12', dez: '12', decembre: '12', december: '12', dezember: '12'
    };
    const norm = text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const dMonthY = norm.match(/\b([0-3]?\d)\.?\s+([a-z]{3,9})\.?\s+(20\d{2})\b/);
    const monthDY = norm.match(/\b([a-z]{3,9})\.?\s+([0-3]?\d),?\s+(20\d{2})\b/);
    if (dMonthY && months[dMonthY[2]]) {
      date = `${dMonthY[3]}-${months[dMonthY[2]]}-${dMonthY[1].padStart(2, '0')}`;
    } else if (monthDY && months[monthDY[1]]) {
      date = `${monthDY[3]}-${months[monthDY[1]]}-${monthDY[2].padStart(2, '0')}`;
    }
  }

  // 2. Extraction du montant total TTC (FR / EN / DE)
  const extractAmountsFromLine = (line) => {
    const matches = [
      ...line.matchAll(
        /(?:^|[^\d])(?:€|\$|£|eur|usd|gbp|chf)?\s*(\d{1,4}(?:[ \u00A0]\d{3})*[.,]\d{2})(?:\s*(?:€|\$|£|eur|usd|gbp|chf))?(?!\d)/gi
      )
    ];
    return matches
      .map((m) => parseFloat(m[1].replace(/[ \u00A0]/g, '').replace(',', '.')))
      .filter((n) => !isNaN(n) && n > 0 && n < 50000);
  };

  let amount = undefined;
  const totalRegex =
    /\b(total\s*ttc|net\s*[aà]\s*payer|total\s*[aà]\s*payer|montant\s*(?:ttc|cb|d[uû])|grand\s*total|amount\s*due|balance\s*due|total\b|summe|gesamt(?:betrag)?|zu\s*zahlen|brutto|carte\s*bancaire|\bcb\b|ec-karte|a\s*payer)/i;
  const ignoreTotalRegex =
    /\b(tva|vat|mwst|ust|h\.?t\.?|netto|subtotal|sub-total|sous[\s-]*total|rendu|change|rückgeld|remise|discount|rabatt|fid[eé]lit[eé]|articles?)\b/i;

  const totalCandidates = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (totalRegex.test(l) && !ignoreTotalRegex.test(l)) {
      const nums = extractAmountsFromLine(l);
      if (nums.length > 0) {
        totalCandidates.push(Math.max(...nums));
      } else if (lines[i + 1]) {
        const nextNums = extractAmountsFromLine(lines[i + 1]);
        if (nextNums.length > 0) totalCandidates.push(Math.max(...nextNums));
      }
    }
  }

  if (totalCandidates.length > 0) {
    amount = Math.max(...totalCandidates);
  } else {
    const currencyAmounts = [];
    for (const l of lines) {
      if (/[€$£]|\b(?:eur|usd|gbp|chf)\b/i.test(l)) currencyAmounts.push(...extractAmountsFromLine(l));
    }
    if (currencyAmounts.length > 0) {
      amount = Math.max(...currencyAmounts);
    } else {
      const allAmounts = lines.flatMap(extractAmountsFromLine);
      if (allAmounts.length > 0) amount = Math.max(...allAmounts);
    }
  }

  // 3. Extraction du nom du commerçant (en-tête du ticket)
  const noiseLine =
    /\b(ticket|facture|receipt|invoice|quittung|rechnung|beleg|justificatif|siret|siren|tva|vat|ust-id|tel|t[eé]l|phone|www\.|http|@|rue\b|avenue\b|av\.|bd\b|boulevard|place\b|chemin\b|street|str\.|straße|strasse|cedex|merci|thank|danke|bienvenue|welcome|willkommen|client|caisse|kasse|date\b|datum\b|heure\b|\d{5})\b/i;
  let merchant = '';
  for (const l of lines.slice(0, 7)) {
    const letters = (l.match(/[A-Za-zÀ-ÿ]/g) || []).length;
    const digits = (l.match(/\d/g) || []).length;
    if (letters >= 3 && letters >= digits && !noiseLine.test(l)) {
      merchant = l.replace(/^[^A-Za-zÀ-ÿ0-9]+|[^A-Za-zÀ-ÿ0-9]+$/g, '').trim();
      break;
    }
  }
  if (merchant && merchant === merchant.toUpperCase() && merchant.length > 4) {
    merchant = merchant
      .toLowerCase()
      .replace(/(^|\s|[-'’])([a-zà-ÿ])/g, (_, sep, ch) => sep + ch.toUpperCase());
  }

  // 4. Catégorie par mots-clés (FR / EN / DE)
  const fullNorm = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const pickCategory = (keywords, targetNames) => {
    if (!keywords.some((kw) => fullNorm.includes(kw))) return '';
    return categories.find((c) => targetNames.some((t) => c.toLowerCase().includes(t))) || '';
  };

  const category =
    pickCategory(
      [
        'brasserie', 'restaurant', 'boulangerie', 'cafe', 'bistrot', 'pizzeria', 'creperie', 'traiteur',
        'formule midi', 'menu', 'dejeuner', 'diner', 'bakery', 'coffee', 'lunch', 'dinner', 'backerei',
        'gasthof', 'imbiss', 'mcdo', 'burger', 'carrefour', 'intermarche', 'leclerc', 'monoprix', 'super u', 'lidl', 'rewe', 'edeka', 'aldi'
      ],
      ['repas']
    ) ||
    pickCategory(
      [
        'sncf', 'ter ', 'tgv', 'peage', 'autoroute', 'aprr', 'vinci', 'sanef', 'parking', 'stationnement',
        'carburant', 'gazole', 'sp95', 'sp98', 'essence', 'totalenergies', 'uber', 'taxi', 'ratp', 'tcl',
        'train', 'flight', 'airline', 'fuel', 'petrol', 'diesel', 'shell', 'aral', 'tankstelle', 'deutsche bahn', 'bahn', 'db ', 'parkhaus'
      ],
      ['transport']
    ) ||
    pickCategory(
      ['hotel', 'ibis', 'novotel', 'kyriad', 'b&b', 'airbnb', 'nuitee', 'sejour', 'chambre', 'room', 'stay', 'ubernachtung', 'zimmer'],
      ['hébergement', 'hebergement']
    ) ||
    pickCategory(
      ['bureau vallee', 'papeterie', 'ramette', 'marqueur', 'stylo', 'imprimerie', 'cartouche', 'enveloppe', 'poste', 'timbre', 'colissimo', 'stationery', 'office', 'postage', 'schreibwaren', 'buromaterial'],
      ['fourniture']
    ) ||
    pickCategory(
      ['decathlon', 'intersport', 'go sport', 'leroy merlin', 'castorama', 'bricorama', 'brico', 'equipement', 'ballon', 'chasuble', 'trophee', 'hardware', 'obi', 'hornbach', 'bauhaus'],
      ['matériel', 'materiel']
    ) ||
    '';

  return {
    date,
    merchant,
    amount,
    category,
    description: ''
  };
};

/**
 * Niveau 2 (Secours automatique) : OCR 100 % local multilingue (FR + EN + DE) via Tesseract.js
 */
const analyzeReceiptLocally = async (dataUrl, categories, onProgress) => {
  const enhanced = await enhanceReceiptForOcr(dataUrl);
  const { createWorker } = await import('tesseract.js');

  const worker = await createWorker(['fra', 'eng', 'deu'], 1, {
    logger: (m) => {
      if (m?.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    }
  });

  try {
    const { data } = await worker.recognize(enhanced);
    return parseReceiptTextMultilingual(data?.text || '', categories);
  } finally {
    await worker.terminate();
  }
};

/**
 * Niveau 1 (Principal) : IA Vision multilingue gratuite via OpenRouter (openrouter/free)
 * Compatible CORS navigateur, sans carte bancaire, comprend FR / EN / DE / ES...
 */
const extractJsonObject = (rawText) => {
  const cleaned = String(rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Format JSON non reconnu dans la réponse IA.');
  }
  return JSON.parse(cleaned.slice(start, end + 1));
};

const analyzeReceiptWithOpenRouter = async (dataUrl, categories, apiKey) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 28000);

  const prompt = `Analyse ce justificatif de note de frais (ticket de caisse ou facture, quelle que soit sa langue : français, anglais, allemand, espagnol, etc.) pour une association française.
Réponds UNIQUEMENT avec un objet JSON valide (aucun texte autour) contenant exactement ces 5 clés :
{
  "date": "YYYY-MM-DD (ou chaîne vide si introuvable)",
  "merchant": "nom du commerçant ou fournisseur",
  "amount": 0.00,
  "category": "choisis exactement une catégorie parmi : ${categories.join(', ')}",
  "description": "courte description en français (ex: Déjeuner réunion bureau)"
}`;

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://assofrais.app',
        'X-Title': 'AssoFrais'
      },
      body: JSON.stringify({
        model: 'openrouter/free',
        temperature: 0.1,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: dataUrl } }
            ]
          }
        ]
      })
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.error) {
      throw new Error(payload?.error?.message || `Statut OpenRouter ${response.status}`);
    }

    const content = payload?.choices?.[0]?.message?.content;
    const text = Array.isArray(content)
      ? content.map((c) => c?.text || '').join('\n')
      : String(content || '');

    return {
      data: extractJsonObject(text),
      modelUsed: payload?.model || 'openrouter/free'
    };
  } finally {
    clearTimeout(timer);
  }
};

const testOpenRouterKey = async (apiKey) => {
  const trimmed = String(apiKey || '').trim();
  if (!trimmed) throw new Error('Saisissez votre clé OpenRouter avant de tester.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${trimmed}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://assofrais.app',
        'X-Title': 'AssoFrais'
      },
      body: JSON.stringify({
        model: 'openrouter/free',
        max_tokens: 16,
        messages: [{ role: 'user', content: 'Réponds uniquement OK.' }]
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.error) {
      throw new Error(payload?.error?.message || `Statut OpenRouter ${response.status}`);
    }
    return payload?.model || 'openrouter/free';
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Point d'entrée hybride :
 * 1) Utilise l'IA Vision multilingue gratuite (OpenRouter) si une clé est configurée.
 * 2) Bascule automatiquement sur l'OCR local multilingue (FR/EN/DE) sinon ou en cas de quota atteint.
 */
const analyzeReceiptSmart = async (dataUrl, categories, openRouterApiKey, onProgress) => {
  if (!dataUrl || !String(dataUrl).includes(',')) {
    throw new Error('Image invalide pour analyse.');
  }

  const trimmedKey = String(openRouterApiKey || '').trim();
  if (trimmedKey) {
    try {
      const { data, modelUsed } = await analyzeReceiptWithOpenRouter(dataUrl, categories, trimmedKey);
      return { data, engine: 'ai', detail: modelUsed };
    } catch (aiErr) {
      console.warn('IA Vision indisponible, bascule sur OCR local:', aiErr?.message || aiErr);
      const localData = await analyzeReceiptLocally(dataUrl, categories, onProgress);
      return { data: localData, engine: 'ocr-fallback', detail: aiErr?.message || '' };
    }
  }

  const localData = await analyzeReceiptLocally(dataUrl, categories, onProgress);
  return { data: localData, engine: 'ocr', detail: 'FR/EN/DE' };
};

/**
 * Construction des données tabulaires pour Excel (.csv) et Google Sheets (TSV)
 */
const buildExportTable = (expenses, membersMap) => {
  const headers = [
    'Date',
    'Membre',
    'IBAN',
    'Type',
    'Commerçant / Trajet',
    'Catégorie',
    'Projet / Événement',
    'Montant (€)',
    'Statut',
    'Commentaire / Motif'
  ];

  const rows = expenses.map((exp) => {
    const member = membersMap[exp.memberId] || {};
    const labelOrRoute =
      exp.type === 'ik'
        ? `${exp.ikDeparture || ''} -> ${exp.ikArrival || ''} (${exp.ikDistance || 0} km${exp.ikRoundTrip ? ' A/R' : ''}, ${exp.ikCv || '5'} CV)`
        : exp.merchant || '';

    const noteText = [
      exp.comment || '',
      exp.rejectionReason ? `Motif refus : ${exp.rejectionReason}` : ''
    ]
      .filter(Boolean)
      .join(' | ')
      .replace(/[\r\n]+/g, ' ');

    return [
      formatDateFR(exp.date),
      exp.memberName || member.name || 'Membre',
      member.iban || '',
      exp.type === 'ik' ? 'IK' : 'Frais classique',
      labelOrRoute,
      exp.category || '',
      exp.project || '',
      (Number(exp.amount) || 0).toFixed(2).replace('.', ','),
      STATUS_CONFIG[exp.status]?.shortLabel || exp.status,
      noteText
    ];
  });

  return { headers, rows };
};

const downloadExcelCSV = (expenses, membersMap, assocName) => {
  const { headers, rows } = buildExportTable(expenses, membersMap);
  const escapeCell = (val) => {
    const s = String(val ?? '');
    if (s.includes(';') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCell).join(';')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (assocName || 'AssoFrais').replace(/[^a-zA-Z0-9_-]/g, '_');
  a.href = url;
  a.download = `${safeName}_notes_de_frais_${todayISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const copyGoogleSheetsTSV = async (expenses, membersMap) => {
  const { headers, rows } = buildExportTable(expenses, membersMap);
  const tsv = [headers, ...rows]
    .map((r) => r.map((cell) => String(cell ?? '').replace(/\t/g, ' ')).join('\t'))
    .join('\n');
  await navigator.clipboard.writeText(tsv);
};

// ============================================================================
// 4. STYLES SYSTÈME (COURBES, SURFACES NAVIGATEUR, ACCESSIBILITÉ)
//    Embarqués directement pour garantir le rendu en environnement autonome
// ============================================================================
const DesignSystemStyles = () => (
  <style>{`
    :root {
      --af-bg: #F6F7F5;
      --af-rail: #ECEEEB;
      --af-surface: #FFFFFF;
      --af-ink: #121714;
      --af-ink-2: #4B5751;
      --af-ink-3: #717E77;
      --af-accent: #0F5C4D;
      --af-accent-hover: #0B4A3E;
      --af-accent-tint: #E9F3F0;
      --af-border: rgba(18, 23, 20, 0.085);
      --af-border-strong: rgba(18, 23, 20, 0.15);
      --af-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
      --af-ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
    }

    .af-root {
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "Segoe UI", Roboto, system-ui, sans-serif;
      font-optical-sizing: auto;
      color: var(--af-ink);
      background-color: var(--af-bg);
      -webkit-tap-highlight-color: transparent;
    }

    .af-root ::selection {
      background: #CFE9E1;
      color: #0B3A30;
    }

    .af-root input,
    .af-root textarea,
    .af-root select {
      caret-color: var(--af-accent);
    }

    .af-root button,
    .af-root a,
    .af-root label {
      touch-action: manipulation;
    }

    .af-root :focus-visible {
      outline: 2px solid var(--af-accent);
      outline-offset: 2px;
    }

    .af-nums {
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum" 1;
    }

    .af-heading {
      letter-spacing: -0.025em;
      text-wrap: balance;
    }

    .af-subheading {
      letter-spacing: -0.015em;
    }

    .af-press {
      transition: transform 130ms var(--af-ease-out), background-color 150ms ease, border-color 150ms ease, color 150ms ease, box-shadow 150ms ease;
    }

    .af-press:active:not(:disabled) {
      transform: scale(0.97);
    }

    .af-row-interactive {
      transition: background-color 140ms ease;
    }

    @media (hover: hover) and (pointer: fine) {
      .af-row-interactive:hover {
        background-color: #F8FAF9;
      }
      .af-btn-primary:hover:not(:disabled) {
        background-color: var(--af-accent-hover);
      }
      .af-btn-secondary:hover:not(:disabled) {
        background-color: #F2F4F2;
        border-color: var(--af-border-strong);
      }
      .af-nav-item:hover {
        background-color: rgba(18, 23, 20, 0.045);
        color: var(--af-ink);
      }
    }

    .af-glass {
      background: rgba(246, 247, 245, 0.84);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
    }

    .af-glass-white {
      background: rgba(255, 255, 255, 0.86);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
    }

    @media (prefers-reduced-transparency: reduce) {
      .af-glass {
        background: #F6F7F5;
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
      }
      .af-glass-white {
        background: #FFFFFF;
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
      }
    }

    .af-surface {
      background: var(--af-surface);
      border: 1px solid var(--af-border);
      box-shadow: 0 1px 2px rgba(18, 23, 20, 0.03), 0 4px 14px -6px rgba(18, 23, 20, 0.05);
    }

    .af-segmented-thumb {
      transition: transform 220ms var(--af-ease-out);
      will-change: transform;
    }

    .af-backdrop {
      transition: opacity 220ms var(--af-ease-out);
    }

    .af-sheet-right {
      transition: transform 280ms var(--af-ease-drawer), opacity 220ms var(--af-ease-out);
    }

    .af-toast-item {
      transition: transform 240ms var(--af-ease-out), opacity 200ms var(--af-ease-out);
    }

    .af-field-flash {
      animation: afFlash 900ms var(--af-ease-out);
    }

    @keyframes afFlash {
      0% { background-color: #DCF2EA; border-color: #0F5C4D; }
      100% { background-color: #FFFFFF; border-color: rgba(18, 23, 20, 0.12); }
    }

    .af-copy-icon {
      transition: transform 180ms var(--af-ease-out), opacity 180ms ease, filter 180ms ease;
    }

    /* Scrollbars discrets alignés sur la palette */
    .af-scroll::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    .af-scroll::-webkit-scrollbar-track {
      background: transparent;
    }
    .af-scroll::-webkit-scrollbar-thumb {
      background: rgba(18, 23, 20, 0.14);
      border-radius: 999px;
      border: 2px solid transparent;
      background-clip: content-box;
    }
    .af-scroll::-webkit-scrollbar-thumb:hover {
      background: rgba(18, 23, 20, 0.25);
      background-clip: content-box;
    }

    .af-no-scrollbar {
      scrollbar-width: none;
      -ms-overflow-style: none;
    }
    .af-no-scrollbar::-webkit-scrollbar {
      display: none;
    }

    @media (prefers-reduced-motion: reduce) {
      .af-press,
      .af-segmented-thumb,
      .af-sheet-right,
      .af-toast-item,
      .af-copy-icon {
        transition-duration: 140ms !important;
      }
      .af-press:active {
        transform: none !important;
      }
      .af-sheet-right {
        transform: none !important;
      }
    }
  `}</style>
);

// ============================================================================
// 5. ERROR BOUNDARY (EMPÊCHE TOUT ÉCRAN BLANC)
// ============================================================================
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || 'Erreur inattendue' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F7F5] text-[#121714] flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl border border-[#121714]/10 shadow-lg p-7 max-w-md w-full space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] text-[#B42318] flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-[#121714]">Impossible d’afficher cette vue</h2>
              <p className="text-sm text-[#4B5751] leading-relaxed">{this.state.errorMessage}</p>
            </div>
            <button
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0F5C4D] text-white font-medium text-sm hover:bg-[#0B4A3E]"
            >
              Recharger l’interface
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// 6. COMPOSANTS UI PARTAGÉS (BADGES, BOUTON COPIE MORPH, TOASTS SONNER-LIKE)
// ============================================================================
const StatusBadge = ({ status }) => {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.soumise;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
};

const CopyButton = ({ value, label, copiedLabel = 'Copié', onCopied, className = '', compact = false }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleCopy = async (e) => {
    e.stopPropagation();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      onCopied?.();
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      onCopied?.(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`af-press af-btn-secondary inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#121714]/12 bg-white text-[#121714] font-medium ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-1.5 text-xs'
      } ${className}`}
    >
      <span className="relative w-3.5 h-3.5 flex items-center justify-center">
        <Copy
          className={`af-copy-icon w-3.5 h-3.5 text-[#4B5751] absolute ${
            copied ? 'opacity-0 scale-75 blur-[2px]' : 'opacity-100 scale-100 blur-0'
          }`}
        />
        <Check
          className={`af-copy-icon w-3.5 h-3.5 text-[#0F5C4D] absolute ${
            copied ? 'opacity-100 scale-100 blur-0' : 'opacity-0 scale-75 blur-[2px]'
          }`}
        />
      </span>
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
};

const ToastList = ({ toasts, onDismiss, onPause, onResume }) => (
  <div
    aria-live="polite"
    className="fixed top-4 md:top-auto md:bottom-5 right-4 left-4 md:left-auto z-[100] flex flex-col gap-2 md:w-[360px] pointer-events-none"
  >
    {toasts.map((t) => (
      <div
        key={t.id}
        onMouseEnter={() => onPause(t.id)}
        onMouseLeave={() => onResume(t.id)}
        className={`af-toast-item pointer-events-auto flex items-start gap-2.5 px-3.5 py-3 rounded-xl border text-sm shadow-lg ${
          t.type === 'error'
            ? 'bg-white border-[#FECACA] text-[#121714]'
            : t.type === 'warning'
            ? 'bg-white border-[#F5D8A8] text-[#121714]'
            : 'bg-[#121714] border-[#121714] text-white'
        }`}
      >
        {t.type === 'error' ? (
          <XCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
        ) : t.type === 'warning' ? (
          <AlertTriangle className="w-4 h-4 text-[#D98218] shrink-0 mt-0.5" />
        ) : (
          <CheckCircle2 className="w-4 h-4 text-[#5CE1BE] shrink-0 mt-0.5" />
        )}
        <span className="flex-1 leading-snug font-medium text-[13px]">{t.message}</span>
        <button
          type="button"
          onClick={() => onDismiss(t.id)}
          aria-label="Fermer la notification"
          className={`p-0.5 rounded-md ${
            t.type === 'success' ? 'text-white/60 hover:text-white' : 'text-[#717E77] hover:text-[#121714]'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    ))}
  </div>
);

// ============================================================================
// 7. TIROIR DE SAISIE (SLIDE-OVER DESKTOP + BOTTOM SHEET GESTUEL MOBILE)
//    Conserve les 2 <label htmlFor> natifs distincts (Caméra / Galerie)
// ============================================================================
const ExpenseFormSheet = ({
  isOpen,
  onClose,
  initialExpense,
  settings,
  currentMember,
  onSave,
  addToast
}) => {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);

  const [tab, setTab] = useState('classic');
  const [date, setDate] = useState(todayISO());
  const [merchant, setMerchant] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(settings.categories[0] || 'Repas');
  const [project, setProject] = useState(settings.projects[0] || 'Fonctionnement');
  const [comment, setComment] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [previewZoom, setPreviewZoom] = useState(false);

  // Champs IK
  const [ikDeparture, setIkDeparture] = useState('');
  const [ikArrival, setIkArrival] = useState('');
  const [ikDistance, setIkDistance] = useState('');
  const [ikRoundTrip, setIkRoundTrip] = useState(true);
  const [ikCv, setIkCv] = useState(currentMember?.defaultCv || '5');

  // États traitement & validation inline
  const [isCompressing, setIsCompressing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [aiFilledFields, setAiFilledFields] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});

  // Gesture drag-to-dismiss sur mobile (1:1 tracking + rubberband + vélocité)
  const sheetRef = useRef(null);
  const dragState = useRef({ active: false, startY: 0, startTime: 0, lastY: 0 });

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
    } else {
      setVisible(false);
      const t = setTimeout(() => setMounted(false), 280);
      return () => clearTimeout(t);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setAiFilledFields({});
    if (initialExpense) {
      setTab(initialExpense.type === 'ik' ? 'ik' : 'classic');
      setDate(initialExpense.date || todayISO());
      setMerchant(initialExpense.merchant || '');
      setAmount(initialExpense.amount ? String(initialExpense.amount) : '');
      setCategory(initialExpense.category || settings.categories[0] || 'Repas');
      setProject(initialExpense.project || settings.projects[0] || 'Fonctionnement');
      setComment(initialExpense.comment || '');
      setReceiptDataUrl(initialExpense.receiptDataUrl || '');
      setIkDeparture(initialExpense.ikDeparture || '');
      setIkArrival(initialExpense.ikArrival || '');
      setIkDistance(initialExpense.ikDistance ? String(initialExpense.ikDistance) : '');
      setIkRoundTrip(initialExpense.ikRoundTrip ?? true);
      setIkCv(initialExpense.ikCv || currentMember?.defaultCv || '5');
    } else {
      setTab('classic');
      setDate(todayISO());
      setMerchant('');
      setAmount('');
      setCategory(settings.categories[0] || 'Repas');
      setProject(settings.projects[0] || 'Fonctionnement');
      setComment('');
      setReceiptDataUrl('');
      setIkDeparture('');
      setIkArrival('');
      setIkDistance('');
      setIkRoundTrip(true);
      setIkCv(currentMember?.defaultCv || '5');
    }
    setPreviewZoom(false);
  }, [isOpen, initialExpense, settings, currentMember]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const onDragStart = (e) => {
    if (window.innerWidth >= 640) return;
    if (dragState.current.active) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragState.current = { active: true, startY: e.clientY, startTime: Date.now(), lastY: 0 };
    if (sheetRef.current) sheetRef.current.style.transition = 'none';
  };

  const onDragMove = (e) => {
    if (!dragState.current.active || !sheetRef.current) return;
    const delta = e.clientY - dragState.current.startY;
    const offset = delta < 0 ? rubberband(delta, 240, 0.35) : delta;
    dragState.current.lastY = delta;
    sheetRef.current.style.transform = `translateY(${offset}px)`;
  };

  const onDragEnd = () => {
    if (!dragState.current.active || !sheetRef.current) return;
    const delta = dragState.current.lastY;
    const elapsed = Math.max(1, Date.now() - dragState.current.startTime);
    const velocity = delta / elapsed;
    dragState.current.active = false;
    sheetRef.current.style.transition = '';

    if (delta > 110 || velocity > 0.35) {
      sheetRef.current.style.transform = '';
      onClose();
    } else {
      sheetRef.current.style.transform = '';
    }
  };

  const ikRate = Number(settings.ikRates?.[ikCv] || 0.636);
  const totalKm = (Number(ikDistance) || 0) * (ikRoundTrip ? 2 : 1);
  const calculatedIkAmount = Math.round(totalKm * ikRate * 100) / 100;

  const handleImageSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsCompressing(true);
    try {
      const compressed = await compressImageFile(file);
      setReceiptDataUrl(compressed);
      addToast('Justificatif compressé et prêt.', 'success');
    } catch (err) {
      addToast(err.message || 'Impossible de lire cette image.', 'error');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSmartScan = async () => {
    if (!receiptDataUrl) {
      addToast('Ajoutez d’abord une photo du justificatif.', 'warning');
      return;
    }
    setIsAnalyzing(true);
    setScanProgress(0);
    try {
      const { data, engine } = await analyzeReceiptSmart(
        receiptDataUrl,
        settings.categories,
        settings.openRouterApiKey,
        (pct) => setScanProgress(pct)
      );
      const flashed = {};
      if (data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
        setDate(data.date);
        flashed.date = true;
      }
      if (data.merchant) {
        setMerchant(data.merchant);
        flashed.merchant = true;
      }
      if (data.amount !== undefined && !isNaN(Number(data.amount))) {
        setAmount(String(data.amount));
        flashed.amount = true;
      }
      if (data.category && settings.categories.includes(data.category)) {
        setCategory(data.category);
        flashed.category = true;
      }
      if (data.description) {
        setComment(data.description);
        flashed.comment = true;
      }
      setAiFilledFields(flashed);
      setFieldErrors({});
      const foundCount = Object.keys(flashed).length;
      if (foundCount > 0) {
        const sourceLabel =
          engine === 'ai'
            ? 'par l’IA Vision'
            : engine === 'ocr-fallback'
            ? 'via OCR local (secours)'
            : 'via OCR local';
        addToast(
          `${foundCount} champ${foundCount > 1 ? 's' : ''} pré-rempli${foundCount > 1 ? 's' : ''} ${sourceLabel}. Vérifiez avant envoi.`,
          'success'
        );
      } else {
        addToast(
          'Texte trop flou pour être lu automatiquement. Complétez les champs manuellement.',
          'warning'
        );
      }
    } catch (err) {
      addToast(
        err?.message || 'Analyse impossible. Complétez les champs manuellement.',
        'warning'
      );
    } finally {
      setIsAnalyzing(false);
      setScanProgress(0);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numericAmount =
      tab === 'ik' ? calculatedIkAmount : parseFloat(String(amount).replace(',', '.')) || 0;

    const errors = {};
    if (tab === 'ik') {
      if (!ikDeparture.trim()) errors.ikDeparture = 'Indiquez le lieu de départ';
      if (!ikArrival.trim()) errors.ikArrival = 'Indiquez le lieu d’arrivée';
      if (totalKm <= 0) errors.ikDistance = 'Indiquez une distance supérieure à 0 km';
    } else {
      if (!merchant.trim()) errors.merchant = 'Indiquez le commerçant ou fournisseur';
      if (numericAmount <= 0) errors.amount = 'Saisissez un montant supérieur à 0 €';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        type: tab,
        date,
        merchant: tab === 'ik' ? `IK : ${ikDeparture.trim()} → ${ikArrival.trim()}` : merchant.trim(),
        amount: numericAmount,
        category: tab === 'ik' ? 'Transport' : category,
        project,
        comment: comment.trim(),
        receiptDataUrl: tab === 'ik' ? '' : receiptDataUrl,
        ikDeparture: tab === 'ik' ? ikDeparture.trim() : '',
        ikArrival: tab === 'ik' ? ikArrival.trim() : '',
        ikDistance: tab === 'ik' ? Number(ikDistance) || 0 : 0,
        ikRoundTrip: tab === 'ik' ? ikRoundTrip : false,
        ikCv: tab === 'ik' ? ikCv : '',
        status: 'soumise',
        rejectionReason: ''
      };
      await onSave(payload, initialExpense?.id);
      onClose();
    } catch {
      addToast('Enregistrement impossible. Réessayez.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!mounted) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-sheet-title"
    >
      {/* Scrim */}
      <div
        onClick={onClose}
        className={`af-backdrop fixed inset-0 bg-[#121714]/40 backdrop-blur-[2px] ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Drawer / Sheet */}
      <div
        ref={sheetRef}
        className={`af-sheet-right relative z-10 w-full sm:max-w-[500px] bg-white sm:h-full max-h-[92dvh] sm:max-h-none rounded-t-[24px] sm:rounded-t-none sm:rounded-l-[20px] shadow-2xl border-t sm:border-t-0 sm:border-l border-[#121714]/10 flex flex-col overflow-hidden ${
          visible
            ? 'translate-y-0 sm:translate-x-0 opacity-100'
            : 'translate-y-full sm:translate-y-0 sm:translate-x-full opacity-95'
        }`}
      >
        {/* Mobile grab handle */}
        <div
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          className="sm:hidden pt-3 pb-1 flex justify-center cursor-grab active:cursor-grabbing touch-none"
        >
          <div className="w-10 h-1 rounded-full bg-[#121714]/20" />
        </div>

        {/* Header */}
        <div className="px-6 py-4 border-b border-[#121714]/8 flex items-center justify-between">
          <div>
            <h2 id="expense-sheet-title" className="af-subheading text-base font-semibold text-[#121714]">
              {initialExpense ? 'Modifier la note de frais' : 'Nouvelle note de frais'}
            </h2>
            <p className="text-xs text-[#717E77] mt-0.5">
              Remboursement membre par virement
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le formulaire"
            className="af-press p-2 rounded-lg text-[#717E77] hover:text-[#121714] hover:bg-[#F2F4F2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Control (Frais classique / Indemnités IK) */}
        <div className="px-6 pt-4 pb-2">
          <div className="relative grid grid-cols-2 p-1 rounded-xl bg-[#ECEEEB] border border-[#121714]/6">
            <div
              aria-hidden="true"
              className="af-segmented-thumb absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-sm border border-[#121714]/6"
              style={{ transform: tab === 'ik' ? 'translateX(100%)' : 'translateX(0%)' }}
            />
            <button
              type="button"
              onClick={() => { setTab('classic'); setFieldErrors({}); }}
              className={`relative z-10 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg ${
                tab === 'classic' ? 'text-[#121714]' : 'text-[#4B5751]'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              Frais classique
            </button>
            <button
              type="button"
              onClick={() => { setTab('ik'); setFieldErrors({}); }}
              className={`relative z-10 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg ${
                tab === 'ik' ? 'text-[#121714]' : 'text-[#4B5751]'
              }`}
            >
              <Car className="w-3.5 h-3.5" />
              Indemnités IK
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="flex-1 flex flex-col overflow-hidden">
          <div className="af-scroll flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {initialExpense?.status === 'refusee' && initialExpense?.rejectionReason && (
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#8A1C14] text-xs leading-relaxed flex gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold block mb-0.5">Motif du refus trésorier</span>
                  {initialExpense.rejectionReason}
                </div>
              </div>
            )}

            {tab === 'classic' ? (
              <>
                {/* Justificatif : 2 <label htmlFor> natifs distincts */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#4B5751]">Justificatif (ticket ou facture)</span>
                    {receiptDataUrl && (
                      <span className="text-[11px] font-medium text-[#0F5C4D]">Photo jointe</span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      id="assofrais-camera-input"
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleImageSelected}
                      className="sr-only"
                    />
                    <label
                      htmlFor="assofrais-camera-input"
                      className="af-press cursor-pointer flex items-center gap-3 p-3.5 rounded-xl border border-dashed border-[#0F5C4D]/35 bg-[#E9F3F0]/55 hover:bg-[#E9F3F0] text-[#0F5C4D]"
                    >
                      <div className="w-9 h-9 rounded-lg bg-white border border-[#0F5C4D]/15 flex items-center justify-center shrink-0">
                        <Camera className="w-4 h-4 text-[#0F5C4D]" />
                      </div>
                      <div className="min-w-0">
                        <span className="block text-xs font-semibold leading-tight">Prendre photo</span>
                        <span className="block text-[11px] text-[#0F5C4D]/75 mt-0.5">Caméra</span>
                      </div>
                    </label>

                    <input
                      id="assofrais-gallery-input"
                      type="file"
                      accept="image/*"
                      onChange={handleImageSelected}
                      className="sr-only"
                    />
                    <label
                      htmlFor="assofrais-gallery-input"
                      className="af-press cursor-pointer flex items-center gap-3 p-3.5 rounded-xl border border-dashed border-[#121714]/20 bg-[#F6F7F5] hover:bg-[#ECEEEB] text-[#121714]"
                    >
                      <div className="w-9 h-9 rounded-lg bg-white border border-[#121714]/10 flex items-center justify-center shrink-0">
                        <ImageIcon className="w-4 h-4 text-[#4B5751]" />
                      </div>
                      <div className="min-w-0">
                        <span className="block text-xs font-semibold leading-tight">Importer</span>
                        <span className="block text-[11px] text-[#717E77] mt-0.5">Galerie / fichier</span>
                      </div>
                    </label>
                  </div>

                  {isCompressing && (
                    <div className="p-3 rounded-xl bg-[#F6F7F5] border border-[#121714]/8 text-xs font-medium text-[#4B5751] flex items-center justify-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#0F5C4D]" />
                      Optimisation de l’image...
                    </div>
                  )}

                  {receiptDataUrl && !isCompressing && (
                    <div className="rounded-xl border border-[#121714]/10 overflow-hidden bg-[#F6F7F5]">
                      <div
                        onClick={() => setPreviewZoom((z) => !z)}
                        className="relative cursor-pointer bg-[#111513] flex items-center justify-center p-3"
                        title="Cliquer pour agrandir"
                      >
                        <img
                          src={receiptDataUrl}
                          alt="Aperçu du justificatif"
                          className={`object-contain rounded transition-all duration-200 ${
                            previewZoom ? 'max-h-80' : 'max-h-32'
                          }`}
                        />
                        <span className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-black/65 text-white text-[11px] font-medium flex items-center gap-1">
                          <ZoomIn className="w-3 h-3" /> {previewZoom ? 'Réduire' : 'Agrandir'}
                        </span>
                      </div>
                      <div className="px-3 py-2 bg-white border-t border-[#121714]/8 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setReceiptDataUrl('')}
                          className="af-press text-xs font-medium text-[#B42318] hover:bg-[#FEF2F2] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Retirer
                        </button>
                        <button
                          type="button"
                          disabled={isAnalyzing}
                          onClick={handleSmartScan}
                          className="af-press af-btn-primary px-3 py-1.5 rounded-lg bg-[#0F5C4D] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          {isAnalyzing ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              {scanProgress > 0 ? `OCR ${scanProgress} %` : 'Analyse en cours...'}
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              {settings.openRouterApiKey ? 'Smart Scan IA' : 'Lire le ticket (OCR)'}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Champs principaux */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                  <div className="sm:col-span-7">
                    <label htmlFor="af-merchant" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Commerçant ou fournisseur
                    </label>
                    <input
                      id="af-merchant"
                      type="text"
                      value={merchant}
                      onChange={(e) => {
                        setMerchant(e.target.value);
                        if (fieldErrors.merchant) setFieldErrors((p) => ({ ...p, merchant: '' }));
                      }}
                      placeholder="Ex : Brasserie Le Central, SNCF"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm bg-white text-[#121714] placeholder:text-[#96A29B] outline-none focus:border-[#0F5C4D] ${
                        fieldErrors.merchant ? 'border-[#DC2626]' : 'border-[#121714]/14'
                      } ${aiFilledFields.merchant ? 'af-field-flash' : ''}`}
                    />
                    {fieldErrors.merchant && (
                      <p className="text-xs text-[#B42318] mt-1">{fieldErrors.merchant}</p>
                    )}
                  </div>

                  <div className="sm:col-span-5">
                    <label htmlFor="af-amount" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Montant TTC (€)
                    </label>
                    <div className="relative">
                      <input
                        id="af-amount"
                        type="number"
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => {
                          setAmount(e.target.value);
                          if (fieldErrors.amount) setFieldErrors((p) => ({ ...p, amount: '' }));
                        }}
                        placeholder="0,00"
                        className={`af-nums w-full pl-3.5 pr-8 py-2.5 rounded-xl border text-sm font-semibold bg-white text-[#121714] placeholder:text-[#96A29B] outline-none focus:border-[#0F5C4D] ${
                          fieldErrors.amount ? 'border-[#DC2626]' : 'border-[#121714]/14'
                        } ${aiFilledFields.amount ? 'af-field-flash' : ''}`}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#717E77] pointer-events-none">
                        €
                      </span>
                    </div>
                    {fieldErrors.amount && (
                      <p className="text-xs text-[#B42318] mt-1">{fieldErrors.amount}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="af-date" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Date
                    </label>
                    <input
                      id="af-date"
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className={`af-nums w-full px-3 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] outline-none focus:border-[#0F5C4D] ${
                        aiFilledFields.date ? 'af-field-flash' : ''
                      }`}
                    />
                  </div>
                  <div>
                    <label htmlFor="af-category" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Catégorie
                    </label>
                    <select
                      id="af-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className={`w-full px-3 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] outline-none focus:border-[#0F5C4D] ${
                        aiFilledFields.category ? 'af-field-flash' : ''
                      }`}
                    >
                      {settings.categories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="af-project" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Projet
                    </label>
                    <select
                      id="af-project"
                      value={project}
                      onChange={(e) => setProject(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] outline-none focus:border-[#0F5C4D]"
                    >
                      {settings.projects.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="af-comment" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                    Précision (facultatif)
                  </label>
                  <textarea
                    id="af-comment"
                    rows={2}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Ex : Déjeuner de préparation de l’assemblée générale"
                    className={`w-full px-3.5 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] placeholder:text-[#96A29B] outline-none focus:border-[#0F5C4D] resize-none ${
                      aiFilledFields.comment ? 'af-field-flash' : ''
                    }`}
                  />
                </div>
              </>
            ) : (
              /* Onglet 2 : Indemnités Kilométriques */
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="af-dep" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Départ
                    </label>
                    <input
                      id="af-dep"
                      type="text"
                      value={ikDeparture}
                      onChange={(e) => {
                        setIkDeparture(e.target.value);
                        if (fieldErrors.ikDeparture) setFieldErrors((p) => ({ ...p, ikDeparture: '' }));
                      }}
                      placeholder="Ex : Chaponost"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm bg-white text-[#121714] placeholder:text-[#96A29B] outline-none focus:border-[#0F5C4D] ${
                        fieldErrors.ikDeparture ? 'border-[#DC2626]' : 'border-[#121714]/14'
                      }`}
                    />
                    {fieldErrors.ikDeparture && (
                      <p className="text-xs text-[#B42318] mt-1">{fieldErrors.ikDeparture}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="af-arr" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Arrivée
                    </label>
                    <input
                      id="af-arr"
                      type="text"
                      value={ikArrival}
                      onChange={(e) => {
                        setIkArrival(e.target.value);
                        if (fieldErrors.ikArrival) setFieldErrors((p) => ({ ...p, ikArrival: '' }));
                      }}
                      placeholder="Ex : Gymnase Municipal"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm bg-white text-[#121714] placeholder:text-[#96A29B] outline-none focus:border-[#0F5C4D] ${
                        fieldErrors.ikArrival ? 'border-[#DC2626]' : 'border-[#121714]/14'
                      }`}
                    />
                    {fieldErrors.ikArrival && (
                      <p className="text-xs text-[#B42318] mt-1">{fieldErrors.ikArrival}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <div>
                    <label htmlFor="af-km" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Distance aller simple (km)
                    </label>
                    <div className="relative">
                      <input
                        id="af-km"
                        type="number"
                        min="0"
                        step="0.5"
                        inputMode="decimal"
                        value={ikDistance}
                        onChange={(e) => {
                          setIkDistance(e.target.value);
                          if (fieldErrors.ikDistance) setFieldErrors((p) => ({ ...p, ikDistance: '' }));
                        }}
                        placeholder="Ex : 25"
                        className={`af-nums w-full pl-3.5 pr-10 py-2.5 rounded-xl border text-sm font-semibold bg-white text-[#121714] placeholder:text-[#96A29B] outline-none focus:border-[#0F5C4D] ${
                          fieldErrors.ikDistance ? 'border-[#DC2626]' : 'border-[#121714]/14'
                        }`}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#717E77]">km</span>
                    </div>
                    {fieldErrors.ikDistance && (
                      <p className="text-xs text-[#B42318] mt-1">{fieldErrors.ikDistance}</p>
                    )}
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#4B5751] mb-1.5">Type de trajet</span>
                    <div className="relative grid grid-cols-2 p-1 rounded-xl bg-[#ECEEEB] border border-[#121714]/6">
                      <div
                        aria-hidden="true"
                        className="af-segmented-thumb absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-sm"
                        style={{ transform: ikRoundTrip ? 'translateX(100%)' : 'translateX(0%)' }}
                      />
                      <button
                        type="button"
                        onClick={() => setIkRoundTrip(false)}
                        className={`relative z-10 py-1.5 text-xs font-medium rounded-lg ${
                          !ikRoundTrip ? 'text-[#121714]' : 'text-[#4B5751]'
                        }`}
                      >
                        Aller simple
                      </button>
                      <button
                        type="button"
                        onClick={() => setIkRoundTrip(true)}
                        className={`relative z-10 py-1.5 text-xs font-medium rounded-lg ${
                          ikRoundTrip ? 'text-[#121714]' : 'text-[#4B5751]'
                        }`}
                      >
                        Aller-retour ×2
                      </button>
                    </div>
                  </div>
                </div>

                {/* Sélecteur rapide de puissance fiscale */}
                <div>
                  <span className="block text-xs font-medium text-[#4B5751] mb-1.5">
                    Puissance fiscale du véhicule
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {['3', '4', '5', '6', '7'].map((cv) => {
                      const active = ikCv === cv;
                      return (
                        <button
                          key={cv}
                          type="button"
                          onClick={() => setIkCv(cv)}
                          className={`af-press py-2 px-1 rounded-xl border text-center ${
                            active
                              ? 'bg-[#E9F3F0] border-[#0F5C4D] text-[#0F5C4D]'
                              : 'bg-white border-[#121714]/12 text-[#4B5751] hover:bg-[#F6F7F5]'
                          }`}
                        >
                          <span className="block text-xs font-semibold">{cv === '7' ? '7+ CV' : `${cv} CV`}</span>
                          <span className="af-nums block text-[10px] opacity-75 mt-0.5">
                            {Number(settings.ikRates?.[cv] || 0).toFixed(3)} €
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Récapitulatif du calcul IK */}
                <div className="p-4 rounded-xl bg-[#F6F7F5] border border-[#121714]/10 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="text-xs font-medium text-[#4B5751] block">Indemnité calculée</span>
                    <span className="af-nums text-xs text-[#717E77] block">
                      {totalKm} km × {ikRate.toFixed(3)} €/km
                    </span>
                  </div>
                  <p className="af-nums text-2xl font-semibold text-[#0F5C4D] tracking-tight">
                    {formatEuro(calculatedIkAmount)}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="af-ik-date" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Date du trajet
                    </label>
                    <input
                      id="af-ik-date"
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="af-nums w-full px-3 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] outline-none focus:border-[#0F5C4D]"
                    />
                  </div>
                  <div>
                    <label htmlFor="af-ik-project" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                      Projet
                    </label>
                    <select
                      id="af-ik-project"
                      value={project}
                      onChange={(e) => setProject(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] outline-none focus:border-[#0F5C4D]"
                    >
                      {settings.projects.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="af-ik-comment" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                    Motif du déplacement
                  </label>
                  <input
                    id="af-ik-comment"
                    type="text"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Ex : Transport du matériel pour le tournoi"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] placeholder:text-[#96A29B] outline-none focus:border-[#0F5C4D]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="px-6 py-4 border-t border-[#121714]/8 bg-[#F6F7F5] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="af-press af-btn-secondary px-4 py-2.5 rounded-xl border border-[#121714]/14 bg-white text-[#121714] text-sm font-medium"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isCompressing}
              className="af-press af-btn-primary px-5 py-2.5 rounded-xl bg-[#0F5C4D] text-white text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 shadow-sm"
            >
              {isSubmitting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              {initialExpense ? 'Enregistrer et resoumettre' : 'Soumettre la note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 8. TIROIR D'INSPECTION (TRÉSORIER AVEC FILE D'ATTENTE + CONSULTATION MEMBRE)
// ============================================================================
const ExpenseInspectorDrawer = ({
  expense,
  queue = [],
  member,
  mode = 'treasurer', // 'treasurer' | 'member'
  onClose,
  onSelectExpense,
  onUpdateStatus,
  onEditExpense,
  onDeleteExpense,
  addToast
}) => {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [showReject, setShowReject] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const currentIndex = useMemo(
    () => (expense ? queue.findIndex((item) => item.id === expense.id) : -1),
    [queue, expense]
  );
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < queue.length - 1;

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setShowReject(false);
    setReason('');
    setConfirmDelete(false);
  }, [expense?.id]);

  const goPrev = useCallback(() => {
    if (hasPrev && onSelectExpense) onSelectExpense(queue[currentIndex - 1]);
  }, [hasPrev, onSelectExpense, queue, currentIndex]);

  const goNext = useCallback(() => {
    if (hasNext && onSelectExpense) onSelectExpense(queue[currentIndex + 1]);
  }, [hasNext, onSelectExpense, queue, currentIndex]);

  useEffect(() => {
    if (!expense) return;
    const onKeyDown = (e) => {
      if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') {
        if (e.key === 'Escape') setShowReject(false);
        return;
      }
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expense, onClose, goPrev, goNext]);

  if (!expense) return null;

  const handleDecision = async (status) => {
    if (status === 'refusee' && !reason.trim()) {
      addToast('Précisez un motif de refus pour informer le membre.', 'warning');
      return;
    }
    setBusy(true);
    try {
      await onUpdateStatus(expense.id, status, status === 'refusee' ? reason.trim() : '');
      // Avance automatique vers la prochaine note "soumise" de la file
      if (mode === 'treasurer' && onSelectExpense) {
        const remainingPending = queue.filter((e) => e.id !== expense.id && e.status === 'soumise');
        if (remainingPending.length > 0 && (status === 'validee' || status === 'refusee')) {
          onSelectExpense(remainingPending[0]);
          return;
        }
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const canMemberModify = mode === 'member' && (expense.status === 'soumise' || expense.status === 'refusee');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspector-title"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#121714]/45 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-[980px] h-full sm:h-[94dvh] sm:mr-4 sm:rounded-2xl bg-white shadow-2xl border border-[#121714]/10 flex flex-col overflow-hidden">
        {/* Top bar avec navigation file d'attente */}
        <div className="px-5 py-3.5 border-b border-[#121714]/8 bg-[#F6F7F5] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <h3 id="inspector-title" className="text-sm font-semibold text-[#121714] truncate">
              {mode === 'treasurer' ? 'Contrôle du justificatif' : 'Détail de la note'}
            </h3>
            <StatusBadge status={expense.status} />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {queue.length > 1 && onSelectExpense && (
              <div className="flex items-center gap-1 mr-2 bg-white border border-[#121714]/10 rounded-lg p-0.5">
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={goPrev}
                  aria-label="Note précédente"
                  className="af-press p-1.5 rounded-md text-[#4B5751] hover:bg-[#F2F4F2] disabled:opacity-35"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="af-nums text-xs font-medium text-[#4B5751] px-1.5">
                  {currentIndex + 1} / {queue.length}
                </span>
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={goNext}
                  aria-label="Note suivante"
                  className="af-press p-1.5 rounded-md text-[#4B5751] hover:bg-[#F2F4F2] disabled:opacity-35"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l’inspecteur"
              className="af-press p-2 rounded-lg text-[#717E77] hover:text-[#121714] hover:bg-[#E5E8E5]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Corps Split-Screen */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          {/* Colonne gauche : Chambre noire justificatif ou Fiche trajet IK */}
          <div className="lg:col-span-7 bg-[#111513] flex flex-col min-h-[280px] lg:min-h-0">
            {expense.type === 'ik' ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-white">
                <div className="w-full max-w-md space-y-6">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-[#0F5C4D]/35 border border-[#5CE1BE]/25 flex items-center justify-center">
                      <Car className="w-5 h-5 text-[#7CE8CA]" />
                    </div>
                    <div>
                      <p className="text-xs text-[#9AA8A0]">Indemnités kilométriques</p>
                      <p className="text-base font-semibold tracking-tight">{formatDateFR(expense.date)}</p>
                    </div>
                  </div>

                  {/* Trajet visuel */}
                  <div className="p-5 rounded-2xl bg-white/[0.06] border border-white/10 space-y-3">
                    <div className="flex items-center gap-3">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#5CE1BE] shrink-0" />
                      <div>
                        <span className="text-[11px] text-[#9AA8A0] block">Départ</span>
                        <span className="text-sm font-medium text-white">{expense.ikDeparture}</span>
                      </div>
                    </div>
                    <div className="ml-1 pl-4 border-l border-dashed border-white/20 py-1 text-xs text-[#9AA8A0] af-nums">
                      {expense.ikDistance} km {expense.ikRoundTrip ? '· Aller-retour (×2)' : '· Aller simple'}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="w-2.5 h-2.5 rounded-full border-2 border-[#5CE1BE] shrink-0" />
                      <div>
                        <span className="text-[11px] text-[#9AA8A0] block">Arrivée</span>
                        <span className="text-sm font-medium text-white">{expense.ikArrival}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="p-3.5 rounded-xl bg-white/[0.05] border border-white/10">
                      <span className="text-[11px] text-[#9AA8A0] block">Distance totale</span>
                      <span className="af-nums text-sm font-semibold mt-1 block">
                        {(Number(expense.ikDistance) || 0) * (expense.ikRoundTrip ? 2 : 1)} km
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/[0.05] border border-white/10">
                      <span className="text-[11px] text-[#9AA8A0] block">Puissance</span>
                      <span className="af-nums text-sm font-semibold mt-1 block">
                        {expense.ikCv === '7' ? '7 CV et +' : `${expense.ikCv} CV`}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#0F5C4D]/35 border border-[#5CE1BE]/25">
                      <span className="text-[11px] text-[#A8DFCF] block">Montant</span>
                      <span className="af-nums text-sm font-semibold text-[#7CE8CA] mt-1 block">
                        {formatEuro(expense.amount)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : expense.receiptDataUrl ? (
              <>
                <div className="af-scroll flex-1 overflow-auto flex items-center justify-center p-6">
                  <img
                    src={expense.receiptDataUrl}
                    alt={`Justificatif ${expense.merchant}`}
                    style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                    className="max-w-full max-h-[460px] object-contain transition-transform duration-200 rounded-lg shadow-xl"
                  />
                </div>
                <div className="px-4 py-3 bg-[#1A201D] border-t border-white/10 flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    aria-label="Dézoomer"
                    className="af-press p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="font-mono text-xs text-white/80 w-12 text-center select-none">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                    aria-label="Zoomer"
                    className="af-press p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <div className="w-px h-4 bg-white/15 mx-1.5" />
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    aria-label="Pivoter à 90 degrés"
                    className="af-press p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                  {(zoom !== 1 || rotation !== 0) && (
                    <button
                      type="button"
                      onClick={() => { setZoom(1); setRotation(0); }}
                      aria-label="Réinitialiser l’affichage"
                      className="af-press px-2.5 py-1.5 rounded-lg text-xs text-white/80 hover:text-white hover:bg-white/10 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Réinitialiser
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-[#9AA8A0] text-center">
                <Receipt className="w-10 h-10 mb-2.5 opacity-45" />
                <p className="text-sm font-medium text-white/80">Aucun justificatif joint</p>
                <p className="text-xs text-[#9AA8A0] mt-1 max-w-xs">
                  Le membre n’a pas ajouté de photo pour cette dépense.
                </p>
              </div>
            )}
          </div>

          {/* Colonne droite : Métadonnées et Décision */}
          <div className="lg:col-span-5 flex flex-col bg-white lg:overflow-hidden">
            <div className="af-scroll flex-1 overflow-y-auto p-6 space-y-5">
              {/* Montant + Commerçant */}
              <div className="pb-5 border-b border-[#121714]/8 space-y-3">
                <div className="flex items-baseline justify-between gap-4">
                  <h4 className="af-subheading text-lg font-semibold text-[#121714] leading-snug">
                    {expense.merchant}
                  </h4>
                  <p className="af-nums text-2xl font-semibold text-[#121714] shrink-0 tracking-tight">
                    {formatEuro(expense.amount)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5751]">
                  <span className="af-nums px-2 py-0.5 rounded-md bg-[#F2F4F2] text-[#121714] font-medium">
                    {formatDateFR(expense.date)}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[#F2F4F2]">{expense.category}</span>
                  <span className="px-2 py-0.5 rounded-md bg-[#E9F3F0] text-[#0F5C4D] font-medium">
                    {expense.project}
                  </span>
                </div>
              </div>

              {/* Coordonnées du membre */}
              <div className="rounded-xl bg-[#F6F7F5] border border-[#121714]/8 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#717E77]">Demandeur</span>
                  <span className="text-sm font-medium text-[#121714]">
                    {expense.memberName || member?.name || 'Membre'}
                  </span>
                </div>
                <div className="pt-2.5 border-t border-[#121714]/8 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs text-[#717E77] block">IBAN de remboursement</span>
                    {member?.iban ? (
                      <span className="font-mono text-xs text-[#121714] font-medium block truncate mt-0.5">
                        {member.iban}
                      </span>
                    ) : (
                      <span className="text-xs text-[#8A4B08] font-medium block mt-0.5">
                        Non renseigné dans le profil
                      </span>
                    )}
                  </div>
                  {member?.iban && (
                    <CopyButton
                      value={member.iban.replace(/\s/g, '')}
                      label="Copier"
                      compact
                      onCopied={() => addToast('IBAN copié dans le presse-papiers.', 'success')}
                    />
                  )}
                </div>
              </div>

              {/* Commentaire */}
              {expense.comment && (
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-[#717E77] block">Commentaire du membre</span>
                  <p className="text-sm text-[#121714] leading-relaxed bg-[#F6F7F5] border border-[#121714]/6 rounded-xl p-3.5">
                    {expense.comment}
                  </p>
                </div>
              )}

              {/* Motif de refus existant */}
              {expense.status === 'refusee' && expense.rejectionReason && (
                <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#8A1C14] leading-relaxed">
                  <span className="font-semibold block mb-1">Motif du refus</span>
                  {expense.rejectionReason}
                </div>
              )}

              {/* Panneau de refus rapide (Trésorier) */}
              {mode === 'treasurer' && showReject && (
                <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] space-y-3">
                  <div className="flex items-center justify-between">
                    <label htmlFor="af-reject-reason" className="text-xs font-semibold text-[#8A1C14]">
                      Motif du refus
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowReject(false)}
                      className="text-xs text-[#717E77] hover:text-[#121714]"
                    >
                      Annuler
                    </button>
                  </div>

                  {/* Motifs fréquents en 1 clic */}
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_REJECTION_REASONS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setReason(preset)}
                        className={`af-press px-2.5 py-1 rounded-lg text-[11px] font-medium border text-left ${
                          reason === preset
                            ? 'bg-[#B42318] text-white border-[#B42318]'
                            : 'bg-white text-[#8A1C14] border-[#FECACA] hover:bg-[#FEE4E2]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <textarea
                    id="af-reject-reason"
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Expliquez au membre ce qui doit être corrigé..."
                    className="w-full p-2.5 rounded-lg border border-[#FCA5A5] text-sm bg-white text-[#121714] outline-none focus:border-[#B42318] resize-none"
                  />

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDecision('refusee')}
                    className="af-press w-full py-2.5 rounded-xl bg-[#B42318] hover:bg-[#912018] text-white text-sm font-medium disabled:opacity-50"
                  >
                    Confirmer le refus
                  </button>
                </div>
              )}
            </div>

            {/* Barre d'actions sticky en bas */}
            <div className="p-4 border-t border-[#121714]/8 bg-[#F6F7F5]">
              {mode === 'treasurer' ? (
                <div className="flex items-center gap-2.5">
                  {expense.status === 'soumise' && !showReject && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setShowReject(true)}
                        className="af-press flex-1 py-2.5 px-4 rounded-xl border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#B42318] font-medium text-sm inline-flex items-center justify-center gap-2"
                      >
                        <XCircle className="w-4 h-4" /> Refuser
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDecision('validee')}
                        className="af-press af-btn-primary flex-[1.4] py-2.5 px-4 rounded-xl bg-[#0F5C4D] text-white font-medium text-sm inline-flex items-center justify-center gap-2 shadow-sm"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Valider la dépense
                      </button>
                    </>
                  )}

                  {expense.status === 'validee' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision('remboursee')}
                      className="af-press af-btn-primary w-full py-2.5 px-4 rounded-xl bg-[#0F5C4D] text-white font-medium text-sm inline-flex items-center justify-center gap-2 shadow-sm"
                    >
                      <CreditCard className="w-4 h-4" /> Marquer comme remboursée
                    </button>
                  )}

                  {(expense.status === 'remboursee' || expense.status === 'refusee') && (
                    <div className="w-full flex items-center justify-between text-xs text-[#4B5751] px-1">
                      <span>
                        {expense.status === 'remboursee'
                          ? 'Dépense clôturée et remboursée.'
                          : 'En attente de correction par le membre.'}
                      </span>
                      <button
                        type="button"
                        onClick={onClose}
                        className="af-press px-3 py-1.5 rounded-lg border border-[#121714]/12 bg-white text-[#121714] font-medium"
                      >
                        Fermer
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2.5">
                  {canMemberModify ? (
                    <>
                      {!confirmDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="af-press px-3.5 py-2.5 rounded-xl border border-[#121714]/12 bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] text-[#B42318] text-sm font-medium inline-flex items-center gap-1.5"
                        >
                          <Trash2 className="w-4 h-4" /> Supprimer
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteExpense?.(expense.id);
                              onClose();
                            }}
                            className="af-press px-3.5 py-2.5 rounded-xl bg-[#B42318] text-white text-xs font-semibold"
                          >
                            Confirmer suppression
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(false)}
                            className="af-press px-2.5 py-2.5 rounded-xl text-xs text-[#4B5751]"
                          >
                            Annuler
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditExpense?.(expense);
                        }}
                        className="af-press af-btn-primary px-4 py-2.5 rounded-xl bg-[#0F5C4D] text-white text-sm font-medium inline-flex items-center gap-2"
                      >
                        <Edit3 className="w-4 h-4" />
                        {expense.status === 'refusee' ? 'Corriger et resoumettre' : 'Modifier'}
                      </button>
                    </>
                  ) : (
                    <div className="w-full flex items-center justify-between text-xs text-[#4B5751] px-1">
                      <span>Note verrouillée après validation.</span>
                      <button
                        type="button"
                        onClick={onClose}
                        className="af-press px-3 py-1.5 rounded-lg border border-[#121714]/12 bg-white text-[#121714] font-medium"
                      >
                        Fermer
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 8b. ÉCRAN DE CONNEXION PRODUCTION (E-MAIL/MOT DE PASSE + GOOGLE)
// ============================================================================
const AuthScreen = ({ associationName }) => {
  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'reset'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setGoogleBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      if (err?.code === 'auth/popup-blocked') {
        try {
          const provider = new GoogleAuthProvider();
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirErr) {
          setErrorMsg(translateAuthError(redirErr));
        }
      } else {
        setErrorMsg(translateAuthError(err));
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('Renseignez votre adresse e-mail.');
      return;
    }

    if (mode === 'reset') {
      setBusy(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg('Un lien de réinitialisation vient d’être envoyé à votre adresse e-mail.');
        setMode('login');
      } catch (err) {
        setErrorMsg(translateAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const cleanName = fullName.trim() || cleanEmail.split('@')[0];
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
        await setDoc(
          doc(getMembersCol(), cred.user.uid),
          { name: cleanName, email: cleanEmail, iban: '', defaultCv: '5' },
          { merge: true }
        ).catch(() => {});
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (err) {
      setErrorMsg(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="af-root min-h-screen flex items-center justify-center p-4 sm:p-6">
      <DesignSystemStyles />
      <div className="w-full max-w-[410px] space-y-6">
        {/* Identité */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[#0F5C4D] text-white flex items-center justify-center font-semibold text-base tracking-tight shadow-sm">
            AF
          </div>
          <div>
            <h1 className="af-heading text-2xl font-semibold text-[#121714]">
              {associationName || 'AssoFrais'}
            </h1>
            <p className="text-sm text-[#4B5751] mt-1">
              Connectez-vous pour gérer vos notes de frais et remboursements.
            </p>
          </div>
        </div>

        {/* Carte d'authentification */}
        <div className="af-surface rounded-2xl p-6 space-y-5">
          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={googleBusy || busy}
                onClick={handleGoogleSignIn}
                className="af-press af-btn-secondary w-full py-2.5 px-4 rounded-xl border border-[#121714]/14 bg-white text-[#121714] text-sm font-medium flex items-center justify-center gap-2.5 disabled:opacity-60"
              >
                {googleBusy ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-[#0F5C4D]" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.29v3.1A12 12 0 0 0 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.1Z" />
                    <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.1c.95-2.84 3.6-4.95 6.72-4.95Z" />
                  </svg>
                )}
                Continuer avec Google
              </button>

              <div className="relative flex items-center">
                <div className="flex-1 border-t border-[#121714]/10" />
                <span className="px-3 text-xs text-[#717E77]">ou par e-mail</span>
                <div className="flex-1 border-t border-[#121714]/10" />
              </div>

              {/* Switcher Connexion / Créer un compte */}
              <div className="relative grid grid-cols-2 p-1 rounded-xl bg-[#ECEEEB] border border-[#121714]/6">
                <div
                  aria-hidden="true"
                  className="af-segmented-thumb absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-xs"
                  style={{ transform: mode === 'signup' ? 'translateX(100%)' : 'translateX(0%)' }}
                />
                <button
                  type="button"
                  onClick={() => { setMode('login'); setErrorMsg(''); setInfoMsg(''); }}
                  className={`relative z-10 py-1.5 text-xs font-semibold ${
                    mode === 'login' ? 'text-[#121714]' : 'text-[#4B5751]'
                  }`}
                >
                  Connexion
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('signup'); setErrorMsg(''); setInfoMsg(''); }}
                  className={`relative z-10 py-1.5 text-xs font-semibold ${
                    mode === 'signup' ? 'text-[#121714]' : 'text-[#4B5751]'
                  }`}
                >
                  Créer un compte
                </button>
              </div>
            </>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#8A1C14] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-xl bg-[#E9F3F0] border border-[#B8DDD3] text-xs text-[#0F5C4D] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                  Nom complet
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex : Camille Dupont"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white outline-none focus:border-[#0F5C4D]"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                Adresse e-mail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#717E77] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="prenom.nom@association.fr"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white outline-none focus:border-[#0F5C4D]"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#4B5751]">
                    Mot de passe
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => { setMode('reset'); setErrorMsg(''); setInfoMsg(''); }}
                      className="text-xs font-medium text-[#0F5C4D] hover:underline"
                    >
                      Mot de passe oublié ?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#717E77] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="6 caractères minimum"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white outline-none focus:border-[#0F5C4D]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || googleBusy}
              className="af-press af-btn-primary w-full py-2.5 px-4 rounded-xl bg-[#0F5C4D] text-white text-sm font-medium inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
            >
              {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
              {mode === 'login'
                ? 'Se connecter'
                : mode === 'signup'
                ? 'Créer mon compte'
                : 'Envoyer le lien de réinitialisation'}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => { setMode('login'); setErrorMsg(''); setInfoMsg(''); }}
                className="w-full py-2 text-xs font-medium text-[#4B5751] hover:text-[#121714]"
              >
                Retour à la connexion
              </button>
            )}
          </form>
        </div>

        <p className="text-center text-xs text-[#717E77]">
          Accès sécurisé Firebase · Vos justificatifs restent privés à votre association.
        </p>
      </div>
    </div>
  );
};

// ============================================================================
// 9. APPLICATION PRINCIPALE
// ============================================================================
function AssoFraisContent() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!firebaseEnabled);

  const [expenses, setExpenses] = useState([]);
  const [members, setMembers] = useState([
    {
      id: 'local-user',
      name: 'Camille Dupont',
      email: 'camille.dupont@asso.fr',
      iban: 'FR76 3000 6000 0112 3456 7890 189',
      defaultCv: '5'
    }
  ]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  // Navigation & UI
  const [roleView, setRoleView] = useState('member'); // 'member' | 'treasurer'
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'profile' | 'transfers' | 'settings'
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [inspectedExpense, setInspectedExpense] = useState(null);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  // Toasts avec pause au survol et quand l'onglet est masqué
  const [toasts, setToasts] = useState([]);
  const toastTimersRef = useRef({});

  // Filtres Membre & Trésorier
  const [memberStatusFilter, setMemberStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');

  // Profil & Paramètres
  const [profileForm, setProfileForm] = useState({ name: '', email: '', iban: '', defaultCv: '5' });
  const [assocNameDraft, setAssocNameDraft] = useState(DEFAULT_SETTINGS.associationName);
  const [openRouterKeyDraft, setOpenRouterKeyDraft] = useState('');
  const [showOpenRouterKey, setShowOpenRouterKey] = useState(false);
  const [testingOpenRouterKey, setTestingOpenRouterKey] = useState(false);
  const [newCat, setNewCat] = useState('');
  const [newProj, setNewProj] = useState('');

  const dismissToast = useCallback((id) => {
    clearTimeout(toastTimersRef.current[id]);
    delete toastTimersRef.current[id];
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleToastDismiss = useCallback(
    (id, delay = 3800) => {
      clearTimeout(toastTimersRef.current[id]);
      toastTimersRef.current[id] = setTimeout(() => dismissToast(id), delay);
    },
    [dismissToast]
  );

  const addToast = useCallback(
    (message, type = 'success') => {
      const id = generateId();
      setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
      scheduleToastDismiss(id, type === 'error' ? 5000 : 3800);
    },
    [scheduleToastDismiss]
  );

  const pauseToast = useCallback((id) => {
    clearTimeout(toastTimersRef.current[id]);
  }, []);

  const resumeToast = useCallback(
    (id) => {
      scheduleToastDismiss(id, 2200);
    },
    [scheduleToastDismiss]
  );

  // Réseau
  useEffect(() => {
    const onOn = () => setIsOnline(true);
    const onOff = () => setIsOnline(false);
    window.addEventListener('online', onOn);
    window.addEventListener('offline', onOff);
    return () => {
      window.removeEventListener('online', onOn);
      window.removeEventListener('offline', onOff);
    };
  }, []);

  // Raccourci clavier rapide 'N' pour nouvelle note (sans animation inutile)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (isFormOpen || inspectedExpense) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (e.key.toLowerCase() === 'n' && roleView === 'member') {
        e.preventDefault();
        setEditingExpense(null);
        setIsFormOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFormOpen, inspectedExpense, roleView]);

  // Auth Firebase (Production : E-mail/Google requis ; Canvas : auto-auth)
  useEffect(() => {
    if (!firebaseEnabled || !auth) return;

    if (isCanvasRuntime) {
      const initCanvasAuth = async () => {
        try {
          if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
            await signInWithCustomToken(auth, __initial_auth_token);
          } else {
            await signInAnonymously(auth);
          }
        } catch (err) {
          console.warn('Auth Firebase Canvas échouée, mode autonome actif.', err);
          setAuthReady(true);
        }
      };
      initCanvasAuth();
    } else {
      getRedirectResult(auth).catch((err) => {
        console.warn('Retour redirection Google:', err?.code || err);
      });
    }

    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const userEmail = (user?.email || '').trim().toLowerCase();
  const canAccessTreasurer = !requiresUserLogin
    ? true
    : TREASURER_EMAILS.length > 0 && TREASURER_EMAILS.includes(userEmail);

  useEffect(() => {
    if (!canAccessTreasurer && roleView === 'treasurer') {
      setRoleView('member');
      setActiveTab('dashboard');
    }
  }, [canAccessTreasurer, roleView]);

  // Listeners Firestore (filtrés selon le rôle pour respecter les règles de sécurité)
  useEffect(() => {
    if (!firebaseEnabled || !db || !user) return;

    const expensesSource = canAccessTreasurer
      ? getExpensesCol()
      : query(getExpensesCol(), where('memberId', '==', user.uid));

    const unsubExp = onSnapshot(
      expensesSource,
      (snap) => setExpenses(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Erreur lecture dépenses:', err)
    );

    const defaultName =
      user.displayName || (user.email ? user.email.split('@')[0] : 'Camille Dupont');

    const unsubMem = canAccessTreasurer
      ? onSnapshot(
          getMembersCol(),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
            setMembers(list);
            if (!list.find((m) => m.id === user.uid)) {
              setDoc(doc(getMembersCol(), user.uid), {
                name: defaultName,
                email: user.email || '',
                iban: '',
                defaultCv: '5'
              }).catch(() => {});
            }
          },
          (err) => console.error('Erreur lecture membres:', err)
        )
      : onSnapshot(
          doc(getMembersCol(), user.uid),
          (snap) => {
            if (snap.exists()) {
              setMembers([{ id: snap.id, ...snap.data() }]);
            } else {
              const initialProfile = {
                name: defaultName,
                email: user.email || '',
                iban: '',
                defaultCv: '5'
              };
              setMembers([{ id: user.uid, ...initialProfile }]);
              setDoc(doc(getMembersCol(), user.uid), initialProfile).catch(() => {});
            }
          },
          (err) => console.error('Erreur lecture profil membre:', err)
        );

    const unsubSet = onSnapshot(
      getSettingsDoc(),
      (snap) => {
        if (snap.exists()) setSettings({ ...DEFAULT_SETTINGS, ...snap.data() });
      },
      (err) => console.error('Erreur lecture paramètres:', err)
    );

    return () => {
      unsubExp();
      unsubMem();
      unsubSet();
    };
  }, [user, canAccessTreasurer]);

  const handleSignOut = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      setExpenses([]);
      setMembers([]);
      setInspectedExpense(null);
      setRoleView('member');
      setActiveTab('dashboard');
      addToast('Vous êtes déconnecté.', 'success');
    } catch {
      addToast('Déconnexion impossible. Réessayez.', 'error');
    }
  };

  useEffect(() => {
    setAssocNameDraft(settings.associationName || 'Mon Association');
    setOpenRouterKeyDraft(settings.openRouterApiKey || '');
  }, [settings.associationName, settings.openRouterApiKey]);

  const currentUserId = user?.uid || 'local-user';

  const membersMap = useMemo(() => {
    const map = {};
    members.forEach((m) => {
      map[m.id] = m;
    });
    return map;
  }, [members]);

  const currentMember = membersMap[currentUserId] || {
    id: currentUserId,
    name: 'Camille Dupont',
    email: '',
    iban: '',
    defaultCv: '5'
  };

  useEffect(() => {
    setProfileForm({
      name: currentMember.name || '',
      email: currentMember.email || '',
      iban: currentMember.iban || '',
      defaultCv: currentMember.defaultCv || '5'
    });
  }, [currentMember.id, currentMember.name, currentMember.email, currentMember.iban, currentMember.defaultCv]);

  // Synchronise la note inspectée si ses données évoluent en temps réel
  const liveInspectedExpense = useMemo(() => {
    if (!inspectedExpense) return null;
    return expenses.find((e) => e.id === inspectedExpense.id) || null;
  }, [inspectedExpense, expenses]);

  // ============================================================================
  // OPÉRATIONS CRUD (FIREBASE + FALLBACK MÉMOIRE)
  // ============================================================================
  const handleSaveExpense = async (payload, expenseId) => {
    const fullRecord = {
      ...payload,
      memberId: currentUserId,
      memberName: currentMember.name || 'Membre',
      updatedAt: new Date().toISOString()
    };

    if (firebaseEnabled && db && user) {
      if (expenseId) {
        await updateDoc(doc(getExpensesCol(), expenseId), fullRecord);
      } else {
        await addDoc(getExpensesCol(), { ...fullRecord, createdAt: new Date().toISOString() });
      }
    } else {
      if (expenseId) {
        setExpenses((prev) => prev.map((e) => (e.id === expenseId ? { ...e, ...fullRecord } : e)));
      } else {
        setExpenses((prev) => [{ id: generateId(), ...fullRecord, createdAt: new Date().toISOString() }, ...prev]);
      }
    }
    addToast(expenseId ? 'Note mise à jour et resoumise.' : 'Note transmise au trésorier.', 'success');
  };

  const handleDeleteExpense = async (expenseId) => {
    if (firebaseEnabled && db && user) {
      await deleteDoc(doc(getExpensesCol(), expenseId));
    } else {
      setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
    }
    addToast('Note de frais supprimée.', 'success');
  };

  const handleUpdateStatus = async (expenseId, newStatus, rejectionReason = '') => {
    const updates = {
      status: newStatus,
      rejectionReason,
      updatedAt: new Date().toISOString()
    };
    if (firebaseEnabled && db && user) {
      await updateDoc(doc(getExpensesCol(), expenseId), updates);
    } else {
      setExpenses((prev) => prev.map((e) => (e.id === expenseId ? { ...e, ...updates } : e)));
    }
    const labelMap = {
      validee: 'Dépense validée et ajoutée aux virements.',
      remboursee: 'Dépense marquée comme remboursée.',
      refusee: 'Dépense refusée. Le membre pourra la corriger.'
    };
    addToast(labelMap[newStatus] || 'Statut mis à jour.', 'success');
  };

  const handleMarkMemberReimbursed = async (expenseIds, memberName) => {
    if (!expenseIds.length) return;
    if (firebaseEnabled && db && user) {
      const batch = writeBatch(db);
      expenseIds.forEach((id) => {
        batch.update(doc(getExpensesCol(), id), { status: 'remboursee', updatedAt: new Date().toISOString() });
      });
      await batch.commit();
    } else {
      setExpenses((prev) =>
        prev.map((e) => (expenseIds.includes(e.id) ? { ...e, status: 'remboursee' } : e))
      );
    }
    addToast(`Virement confirmé pour ${memberName} (${expenseIds.length} note${expenseIds.length > 1 ? 's' : ''}).`, 'success');
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const updated = {
      name: profileForm.name.trim() || 'Membre',
      email: profileForm.email.trim(),
      iban: formatIBAN(profileForm.iban),
      defaultCv: profileForm.defaultCv
    };
    if (firebaseEnabled && db && user) {
      await setDoc(doc(getMembersCol(), user.uid), updated, { merge: true });
    } else {
      setMembers((prev) => {
        const exists = prev.some((m) => m.id === currentUserId);
        if (exists) return prev.map((m) => (m.id === currentUserId ? { ...m, ...updated } : m));
        return [...prev, { id: currentUserId, ...updated }];
      });
    }
    addToast('Profil et coordonnées bancaires enregistrés.', 'success');
  };

  const handleSaveSettings = async (nextSettings, toastMsg = 'Paramètres enregistrés.') => {
    setSettings(nextSettings);
    if (firebaseEnabled && db && user) {
      await setDoc(getSettingsDoc(), nextSettings, { merge: true });
    }
    if (toastMsg) addToast(toastMsg, 'success');
  };

  const handleLoadDemoData = async () => {
    const demoExpenses = [
      {
        type: 'classic',
        date: '2026-12-12',
        merchant: 'Brasserie Le Central',
        amount: 24.5,
        category: 'Repas',
        project: 'Assemblée Générale',
        comment: 'Déjeuner préparation AG avec le bureau',
        status: 'soumise',
        receiptDataUrl: generateDemoReceiptSvg('BRASSERIE LE CENTRAL', '12/12/2026', '24,50 €', [
          { label: 'Formule Midi x1', price: '18,50 €' },
          { label: 'Café & Eau', price: '6,00 €' }
        ]),
        memberId: currentUserId,
        memberName: currentMember.name || 'Camille Dupont'
      },
      {
        type: 'classic',
        date: '2026-12-10',
        merchant: 'Bureau Vallée',
        amount: 38.9,
        category: 'Fournitures',
        project: 'Fonctionnement',
        comment: 'Ramettes papier A4 et marqueurs tableau blanc',
        status: 'validee',
        receiptDataUrl: generateDemoReceiptSvg('BUREAU VALLÉE', '10/12/2026', '38,90 €', [
          { label: 'Papier A4 80g x3', price: '22,50 €' },
          { label: 'Lot Marqueurs', price: '16,40 €' }
        ]),
        memberId: currentUserId,
        memberName: currentMember.name || 'Camille Dupont'
      },
      {
        type: 'ik',
        date: '2026-12-08',
        merchant: 'IK : Chaponost → Villefranche',
        amount: 40.7,
        category: 'Transport',
        project: 'Tournoi annuel',
        comment: 'Transport matériel et trophées',
        ikDeparture: 'Chaponost',
        ikArrival: 'Villefranche-sur-Saône',
        ikDistance: 32,
        ikRoundTrip: true,
        ikCv: '5',
        status: 'soumise',
        receiptDataUrl: '',
        memberId: currentUserId,
        memberName: currentMember.name || 'Camille Dupont'
      },
      {
        type: 'classic',
        date: '2026-12-02',
        merchant: 'SNCF Connect',
        amount: 64.0,
        category: 'Transport',
        project: 'Déplacements',
        comment: 'Billet A/R réunion fédération régionale',
        status: 'remboursee',
        receiptDataUrl: generateDemoReceiptSvg('SNCF CONNECT', '02/12/2026', '64,00 €', [
          { label: 'TER Aller-Retour', price: '64,00 €' }
        ]),
        memberId: currentUserId,
        memberName: currentMember.name || 'Camille Dupont'
      },
      {
        type: 'classic',
        date: '2026-12-04',
        merchant: 'Décathlon Pro',
        amount: 89.0,
        category: 'Matériel',
        project: 'Tournoi annuel',
        comment: 'Achat ballons et chasubles',
        status: 'refusee',
        rejectionReason: 'Merci de joindre la facture détaillée (le ticket CB seul ne suffit pas).',
        receiptDataUrl: generateDemoReceiptSvg('DÉCATHLON PRO', '04/12/2026', '89,00 €', [
          { label: 'Lot Équipement', price: '89,00 €' }
        ]),
        memberId: currentUserId,
        memberName: currentMember.name || 'Camille Dupont'
      }
    ];

    if (firebaseEnabled && db && user) {
      const batch = writeBatch(db);
      demoExpenses.forEach((item) => {
        batch.set(doc(getExpensesCol()), { ...item, createdAt: new Date().toISOString() });
      });
      await batch.commit();
    } else {
      setExpenses((prev) => [
        ...demoExpenses.map((item) => ({ id: generateId(), ...item, createdAt: new Date().toISOString() })),
        ...prev
      ]);
    }
    addToast('5 notes de démonstration ajoutées.', 'success');
  };

  // ============================================================================
  // CALCULS & FILTRES
  // ============================================================================
  const myExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.memberId === currentUserId)
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [expenses, currentUserId]
  );

  const filteredMemberExpenses = useMemo(() => {
    if (memberStatusFilter === 'all') return myExpenses;
    return myExpenses.filter((e) => e.status === memberStatusFilter);
  }, [myExpenses, memberStatusFilter]);

  const memberStats = useMemo(() => {
    return myExpenses.reduce(
      (acc, e) => {
        const amt = Number(e.amount) || 0;
        if (e.status === 'soumise') {
          acc.pending += amt;
          acc.pendingCount += 1;
        }
        if (e.status === 'validee') {
          acc.validated += amt;
          acc.validatedCount += 1;
        }
        if (e.status === 'remboursee') {
          acc.reimbursed += amt;
          acc.reimbursedCount += 1;
        }
        if (e.status === 'refusee') acc.refusedCount += 1;
        return acc;
      },
      { pending: 0, pendingCount: 0, validated: 0, validatedCount: 0, reimbursed: 0, reimbursedCount: 0, refusedCount: 0 }
    );
  }, [myExpenses]);

  const treasurerStats = useMemo(() => {
    return expenses.reduce(
      (acc, e) => {
        const amt = Number(e.amount) || 0;
        if (e.status === 'soumise') {
          acc.toValidateCount += 1;
          acc.toValidateAmt += amt;
        }
        if (e.status === 'validee') {
          acc.toTransferCount += 1;
          acc.toTransferAmt += amt;
        }
        if (e.status === 'remboursee') {
          acc.reimbursedCount += 1;
          acc.reimbursedAmt += amt;
        }
        return acc;
      },
      { toValidateCount: 0, toValidateAmt: 0, toTransferCount: 0, toTransferAmt: 0, reimbursedCount: 0, reimbursedAmt: 0 }
    );
  }, [expenses]);

  const filteredTreasurerExpenses = useMemo(() => {
    return expenses
      .filter((e) => {
        if (statusFilter !== 'all' && e.status !== statusFilter) return false;
        if (projectFilter !== 'all' && e.project !== projectFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const hit =
            (e.merchant || '').toLowerCase().includes(q) ||
            (e.memberName || '').toLowerCase().includes(q) ||
            (e.category || '').toLowerCase().includes(q) ||
            (e.project || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [expenses, statusFilter, projectFilter, searchQuery]);

  const groupedTransfers = useMemo(() => {
    const groups = {};
    expenses
      .filter((e) => e.status === 'validee')
      .forEach((e) => {
        if (!groups[e.memberId]) {
          groups[e.memberId] = {
            memberId: e.memberId,
            memberName: e.memberName || membersMap[e.memberId]?.name || 'Membre',
            iban: membersMap[e.memberId]?.iban || '',
            expenses: [],
            total: 0
          };
        }
        groups[e.memberId].expenses.push(e);
        groups[e.memberId].total += Number(e.amount) || 0;
      });
    return Object.values(groups).sort((a, b) => b.total - a.total);
  }, [expenses, membersMap]);

  const totalPendingTransferAmount = useMemo(
    () => groupedTransfers.reduce((sum, g) => sum + g.total, 0),
    [groupedTransfers]
  );

  const ibanState = getIbanStatus(currentMember.iban);

  const switchRole = (nextRole) => {
    if (nextRole === 'treasurer' && !canAccessTreasurer) return;
    setRoleView(nextRole);
    setActiveTab('dashboard');
    setInspectedExpense(null);
  };

  const showDemoTools = !firebaseEnabled || isCanvasRuntime;

  if (!authReady) {
    return (
      <div className="af-root min-h-screen flex items-center justify-center p-6">
        <DesignSystemStyles />
        <div className="w-full max-w-sm space-y-3">
          <div className="h-5 w-36 rounded-md bg-[#E3E6E3] animate-pulse" />
          <div className="h-24 rounded-2xl bg-white border border-[#121714]/8 animate-pulse" />
          <div className="h-14 rounded-2xl bg-white border border-[#121714]/8 animate-pulse" />
        </div>
      </div>
    );
  }

  if (requiresUserLogin && !user) {
    return <AuthScreen associationName={settings.associationName} />;
  }

  return (
    <div className="af-root min-h-screen flex flex-col md:flex-row">
      <DesignSystemStyles />
      <ToastList
        toasts={toasts}
        onDismiss={dismissToast}
        onPause={pauseToast}
        onResume={resumeToast}
      />

      {/* ================================================================
          RAIL DE NAVIGATION DESKTOP (SECONDE COUCHE NEUTRE ARCHITECTURALE)
      ================================================================ */}
      <aside className="hidden md:flex md:w-[252px] bg-[#ECEEEB] border-r border-[#121714]/8 flex-col justify-between shrink-0 sticky top-0 h-screen">
        <div className="p-4 space-y-6">
          {/* Identité de l'association */}
          <div className="flex items-center gap-3 px-1.5 pt-1">
            <div className="w-9 h-9 rounded-xl bg-[#0F5C4D] text-white flex items-center justify-center font-semibold text-xs tracking-tight shadow-sm shrink-0">
              AF
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-sm text-[#121714] truncate leading-tight">
                {settings.associationName}
              </p>
              <p className="text-[11px] text-[#717E77] mt-0.5">AssoFrais</p>
            </div>
          </div>

          {/* Switcher de rôle segmenté (visible uniquement pour les trésoriers autorisés) */}
          {canAccessTreasurer && (
            <div className="relative grid grid-cols-2 p-1 rounded-xl bg-[#E1E4E0] border border-[#121714]/6">
              <div
                aria-hidden="true"
                className="af-segmented-thumb absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-sm border border-[#121714]/6"
                style={{ transform: roleView === 'treasurer' ? 'translateX(100%)' : 'translateX(0%)' }}
              />
              <button
                type="button"
                onClick={() => switchRole('member')}
                className={`relative z-10 py-1.5 rounded-lg text-xs font-semibold ${
                  roleView === 'member' ? 'text-[#121714]' : 'text-[#4B5751]'
                }`}
              >
                Membre
              </button>
              <button
                type="button"
                onClick={() => switchRole('treasurer')}
                className={`relative z-10 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  roleView === 'treasurer' ? 'text-[#121714]' : 'text-[#4B5751]'
                }`}
              >
                Trésorier
                {treasurerStats.toValidateCount > 0 && (
                  <span className="af-nums px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-[#FEF6E7] text-[#8A4B08] border border-[#F5D8A8]">
                    {treasurerStats.toValidateCount}
                  </span>
                )}
              </button>
            </div>
          )}

          {/* Action principale (Membre) */}
          {roleView === 'member' && (
            <button
              type="button"
              onClick={() => { setEditingExpense(null); setIsFormOpen(true); }}
              className="af-press af-btn-primary w-full py-2.5 px-3.5 rounded-xl bg-[#0F5C4D] text-white text-sm font-medium flex items-center justify-between shadow-sm"
            >
              <span className="inline-flex items-center gap-2">
                <Plus className="w-4 h-4" /> Nouvelle note
              </span>
              <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/15 text-white/90">
                N
              </kbd>
            </button>
          )}

          {/* Navigation principale */}
          <nav className="space-y-1" aria-label="Navigation principale">
            {roleView === 'member' ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('dashboard')}
                  className={`af-nav-item w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium ${
                    activeTab === 'dashboard'
                      ? 'bg-white text-[#121714] shadow-xs border border-[#121714]/8'
                      : 'text-[#4B5751] border border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <LayoutDashboard className="w-4 h-4 text-[#0F5C4D]" />
                    Mes dépenses
                  </span>
                  {myExpenses.length > 0 && (
                    <span className="af-nums text-xs text-[#717E77]">{myExpenses.length}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className={`af-nav-item w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium ${
                    activeTab === 'profile'
                      ? 'bg-white text-[#121714] shadow-xs border border-[#121714]/8'
                      : 'text-[#4B5751] border border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <User className="w-4 h-4 text-[#0F5C4D]" />
                    Profil & IBAN
                  </span>
                  {ibanState !== 'valid' && (
                    <span className="w-2 h-2 rounded-full bg-[#D98218]" title="IBAN à compléter" />
                  )}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('dashboard')}
                  className={`af-nav-item w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium ${
                    activeTab === 'dashboard'
                      ? 'bg-white text-[#121714] shadow-xs border border-[#121714]/8'
                      : 'text-[#4B5751] border border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <LayoutDashboard className="w-4 h-4 text-[#0F5C4D]" />
                    Contrôle & exports
                  </span>
                  {treasurerStats.toValidateCount > 0 && (
                    <span className="af-nums px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#FEF6E7] text-[#8A4B08]">
                      {treasurerStats.toValidateCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('transfers')}
                  className={`af-nav-item w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium ${
                    activeTab === 'transfers'
                      ? 'bg-white text-[#121714] shadow-xs border border-[#121714]/8'
                      : 'text-[#4B5751] border border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <CreditCard className="w-4 h-4 text-[#0F5C4D]" />
                    Virements groupés
                  </span>
                  {groupedTransfers.length > 0 && (
                    <span className="af-nums px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#EFF6FF] text-[#1D4ED8]">
                      {groupedTransfers.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className={`af-nav-item w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium ${
                    activeTab === 'settings'
                      ? 'bg-white text-[#121714] shadow-xs border border-[#121714]/8'
                      : 'text-[#4B5751] border border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Settings className="w-4 h-4 text-[#0F5C4D]" />
                    Paramètres
                  </span>
                </button>
              </>
            )}
          </nav>
        </div>

        {/* Pied de rail : Utilisateur + État de synchronisation */}
        <div className="p-4 border-t border-[#121714]/8 space-y-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => { setRoleView('member'); setActiveTab('profile'); }}
              className="af-nav-item flex-1 min-w-0 flex items-center gap-2.5 p-2 rounded-xl text-left"
            >
              <div className="w-8 h-8 rounded-full bg-[#DCE9E4] text-[#0F5C4D] font-semibold text-xs flex items-center justify-center shrink-0">
                {getInitials(currentMember.name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#121714] truncate">{currentMember.name}</p>
                <p className="text-[11px] text-[#717E77] truncate">
                  {ibanState === 'valid' ? 'IBAN enregistré' : 'IBAN à renseigner'}
                </p>
              </div>
            </button>
            {requiresUserLogin && user && (
              <button
                type="button"
                onClick={handleSignOut}
                title="Se déconnecter"
                aria-label="Se déconnecter"
                className="af-press p-2 rounded-xl text-[#717E77] hover:text-[#B42318] hover:bg-white/70 shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="px-2 flex items-center justify-between text-[11px] text-[#717E77]">
            <span className="inline-flex items-center gap-1.5">
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-[#108A72]" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-[#D98218]" />
              )}
              {isOnline ? 'En ligne' : 'Hors-ligne'}
            </span>
            <span className="inline-flex items-center gap-1">
              <Database className="w-3 h-3 text-[#717E77]" />
              {firebaseEnabled ? 'Cloud' : 'Mode local'}
            </span>
          </div>
        </div>
      </aside>

      {/* ================================================================
          CONTENU PRINCIPAL
      ================================================================ */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* En-tête mobile translucide */}
        <header className="md:hidden af-glass sticky top-0 z-30 border-b border-[#121714]/8 px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0F5C4D] text-white flex items-center justify-center font-semibold text-xs shrink-0">
              AF
            </div>
            <p className="font-semibold text-sm text-[#121714] truncate">
              {settings.associationName}
            </p>
          </div>

          {canAccessTreasurer ? (
            <div className="relative grid grid-cols-2 p-0.5 rounded-lg bg-[#E4E7E3] border border-[#121714]/6 shrink-0">
              <div
                aria-hidden="true"
                className="af-segmented-thumb absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-white shadow-xs"
                style={{ transform: roleView === 'treasurer' ? 'translateX(100%)' : 'translateX(0%)' }}
              />
              <button
                type="button"
                onClick={() => switchRole('member')}
                className={`relative z-10 px-2.5 py-1 text-[11px] font-semibold ${
                  roleView === 'member' ? 'text-[#121714]' : 'text-[#4B5751]'
                }`}
              >
                Membre
              </button>
              <button
                type="button"
                onClick={() => switchRole('treasurer')}
                className={`relative z-10 px-2.5 py-1 text-[11px] font-semibold ${
                  roleView === 'treasurer' ? 'text-[#121714]' : 'text-[#4B5751]'
                }`}
              >
                Trésorier
              </button>
            </div>
          ) : (
            requiresUserLogin &&
            user && (
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Se déconnecter"
                className="af-press p-2 rounded-lg text-[#4B5751] hover:text-[#B42318]"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )
          )}
        </header>

        <main className="flex-1 px-4 sm:px-8 lg:px-10 py-6 sm:py-8 pb-28 md:pb-12 max-w-[1120px] w-full mx-auto">
          {/* ==================== VUE MEMBRE : MES DÉPENSES ==================== */}
          {roleView === 'member' && activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* En-tête de vue */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="af-heading text-2xl font-semibold text-[#121714]">Mes dépenses</h1>
                  <p className="text-sm text-[#4B5751] mt-1">
                    Suivez l’avancement de vos remboursements, {currentMember.name.split(' ')[0]}.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {showDemoTools && expenses.length === 0 && (
                    <button
                      type="button"
                      onClick={handleLoadDemoData}
                      className="af-press af-btn-secondary px-3.5 py-2 rounded-xl border border-[#121714]/12 bg-white text-[#121714] text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#0F5C4D]" /> Charger des exemples
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setEditingExpense(null); setIsFormOpen(true); }}
                    className="hidden sm:inline-flex af-press af-btn-primary items-center gap-2 px-4 py-2 rounded-xl bg-[#0F5C4D] text-white font-medium text-sm shadow-sm"
                  >
                    <Plus className="w-4 h-4" /> Nouvelle note
                  </button>
                </div>
              </div>

              {/* Bandeau discret si IBAN manquant */}
              {ibanState !== 'valid' && (
                <div className="rounded-xl bg-[#FEF6E7] border border-[#F5D8A8] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-sm">
                  <div className="flex items-center gap-2.5 text-[#8A4B08]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span className="text-xs sm:text-[13px] font-medium">
                      Renseignez votre IBAN pour permettre au trésorier d’effectuer vos virements.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    className="af-press text-xs font-semibold text-[#8A4B08] underline underline-offset-4 hover:text-[#6B3805] self-start sm:self-auto"
                  >
                    Compléter mon IBAN
                  </button>
                </div>
              )}

              {/* Bandeau financier unifié (cliquable pour filtrer) */}
              <div className="af-surface rounded-2xl grid grid-cols-3 divide-x divide-[#121714]/8 overflow-hidden">
                {[
                  {
                    key: 'soumise',
                    label: 'En attente',
                    amount: memberStats.pending,
                    count: memberStats.pendingCount,
                    dot: 'bg-[#D98218]',
                    amountClass: 'text-[#121714]'
                  },
                  {
                    key: 'validee',
                    label: 'Validé à virer',
                    mobileLabel: 'Validé',
                    amount: memberStats.validated,
                    count: memberStats.validatedCount,
                    dot: 'bg-[#2563EB]',
                    amountClass: 'text-[#121714]'
                  },
                  {
                    key: 'remboursee',
                    label: 'Remboursé',
                    amount: memberStats.reimbursed,
                    count: memberStats.reimbursedCount,
                    dot: 'bg-[#108A72]',
                    amountClass: 'text-[#0F5C4D]'
                  }
                ].map((metric) => {
                  const selected = memberStatusFilter === metric.key;
                  return (
                    <button
                      key={metric.key}
                      type="button"
                      onClick={() =>
                        setMemberStatusFilter((cur) => (cur === metric.key ? 'all' : metric.key))
                      }
                      className={`text-left p-4 sm:p-5 transition-colors ${
                        selected ? 'bg-[#F2F7F5]' : 'bg-white hover:bg-[#FAFBF9]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${metric.dot}`} />
                        <span className="text-xs font-medium text-[#4B5751] truncate">
                          {metric.mobileLabel ? (
                            <>
                              <span className="sm:hidden">{metric.mobileLabel}</span>
                              <span className="hidden sm:inline">{metric.label}</span>
                            </>
                          ) : (
                            metric.label
                          )}
                        </span>
                      </div>
                      <p className={`af-nums text-lg sm:text-2xl font-semibold mt-1.5 tracking-tight ${metric.amountClass}`}>
                        {formatEuro(metric.amount)}
                      </p>
                      <p className="af-nums text-[11px] text-[#717E77] mt-0.5">
                        {metric.count} note{metric.count > 1 ? 's' : ''}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Barre de filtres rapide si des notes existent */}
              {myExpenses.length > 0 && (
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="af-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
                    {[
                      { id: 'all', label: `Toutes (${myExpenses.length})` },
                      { id: 'soumise', label: 'À valider' },
                      { id: 'validee', label: 'Validées' },
                      { id: 'remboursee', label: 'Remboursées' },
                      ...(memberStats.refusedCount > 0
                        ? [{ id: 'refusee', label: `Refusées (${memberStats.refusedCount})` }]
                        : [])
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setMemberStatusFilter(f.id)}
                        className={`af-press px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border ${
                          memberStatusFilter === f.id
                            ? 'bg-[#121714] text-white border-[#121714]'
                            : 'bg-white text-[#4B5751] border-[#121714]/10 hover:bg-[#F2F4F2]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Registre unifié des dépenses */}
              {myExpenses.length === 0 ? (
                <div className="af-surface rounded-2xl p-10 sm:p-14 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#E9F3F0] text-[#0F5C4D] flex items-center justify-center mx-auto">
                    <Receipt className="w-6 h-6" />
                  </div>
                  <h2 className="af-subheading text-base font-semibold text-[#121714] mt-4">
                    Aucune note de frais enregistrée
                  </h2>
                  <p className="text-sm text-[#4B5751] max-w-md mx-auto mt-1.5 leading-relaxed">
                    Photographiez un justificatif pour le pré-remplir avec l’IA, ou déclarez un trajet en indemnités kilométriques.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => { setEditingExpense(null); setIsFormOpen(true); }}
                      className="af-press af-btn-primary px-4 py-2.5 rounded-xl bg-[#0F5C4D] text-white text-sm font-medium inline-flex items-center gap-2 shadow-sm"
                    >
                      <Plus className="w-4 h-4" /> Créer ma première note
                    </button>
                    {showDemoTools && (
                      <button
                        type="button"
                        onClick={handleLoadDemoData}
                        className="af-press af-btn-secondary px-4 py-2.5 rounded-xl bg-white border border-[#121714]/14 text-[#121714] text-sm font-medium inline-flex items-center gap-2"
                      >
                        <Sparkles className="w-4 h-4 text-[#0F5C4D]" /> Charger 5 exemples
                      </button>
                    )}
                  </div>
                </div>
              ) : filteredMemberExpenses.length === 0 ? (
                <div className="af-surface rounded-2xl p-10 text-center space-y-2">
                  <p className="text-sm font-medium text-[#121714]">Aucune note dans ce statut</p>
                  <button
                    type="button"
                    onClick={() => setMemberStatusFilter('all')}
                    className="text-xs font-semibold text-[#0F5C4D] hover:underline"
                  >
                    Afficher toutes mes dépenses
                  </button>
                </div>
              ) : (
                <div className="af-surface rounded-2xl divide-y divide-[#121714]/8 overflow-hidden">
                  {filteredMemberExpenses.map((exp) => (
                    <div
                      key={exp.id}
                      onClick={() => setInspectedExpense(exp)}
                      className="af-row-interactive p-4 sm:px-5 cursor-pointer"
                    >
                      <div className="flex items-start gap-3.5">
                        {/* Miniature justificatif ou icône IK */}
                        <div className="w-11 h-11 rounded-xl bg-[#F6F7F5] border border-[#121714]/8 flex items-center justify-center shrink-0 overflow-hidden">
                          {exp.type === 'ik' ? (
                            <Car className="w-5 h-5 text-[#0F5C4D]" />
                          ) : exp.receiptDataUrl ? (
                            <img src={exp.receiptDataUrl} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <Receipt className="w-5 h-5 text-[#717E77]" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-[#121714] truncate">
                                {exp.merchant}
                              </h3>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#717E77] mt-0.5">
                                <span className="af-nums">{formatDateFR(exp.date)}</span>
                                <span>{exp.category}</span>
                                <span className="text-[#0F5C4D] font-medium">{exp.project}</span>
                              </div>
                            </div>

                            <div className="text-right shrink-0 flex flex-col items-end gap-1">
                              <span className="af-nums text-[15px] font-semibold text-[#121714]">
                                {formatEuro(exp.amount)}
                              </span>
                              <StatusBadge status={exp.status} />
                            </div>
                          </div>

                          {/* Appel à action inline pour une dépense refusée */}
                          {exp.status === 'refusee' && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="mt-3 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <p className="text-xs text-[#8A1C14] leading-relaxed">
                                <span className="font-semibold">Motif :</span> {exp.rejectionReason}
                              </p>
                              <button
                                type="button"
                                onClick={() => { setEditingExpense(exp); setIsFormOpen(true); }}
                                className="af-press px-3 py-1.5 rounded-lg bg-[#B42318] hover:bg-[#912018] text-white text-xs font-medium shrink-0 self-start sm:self-auto"
                              >
                                Corriger et resoumettre
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== VUE MEMBRE : MON PROFIL & IBAN ==================== */}
          {roleView === 'member' && activeTab === 'profile' && (
            <div className="max-w-3xl space-y-6">
              <div>
                <h1 className="af-heading text-2xl font-semibold text-[#121714]">Profil et coordonnées bancaires</h1>
                <p className="text-sm text-[#4B5751] mt-1">
                  Ces informations apparaissent sur les ordres de virement du trésorier.
                </p>
              </div>

              <form onSubmit={handleSaveProfile} className="af-surface rounded-2xl divide-y divide-[#121714]/8">
                {/* Identité */}
                <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                  <div className="md:col-span-4">
                    <h2 className="text-sm font-semibold text-[#121714]">Identité</h2>
                    <p className="text-xs text-[#717E77] mt-1 leading-relaxed">
                      Nom affiché sur vos justificatifs et exports comptables.
                    </p>
                  </div>
                  <div className="md:col-span-8 space-y-4">
                    <div>
                      <label htmlFor="prof-name" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                        Nom complet
                      </label>
                      <input
                        id="prof-name"
                        type="text"
                        required
                        value={profileForm.name}
                        onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] outline-none focus:border-[#0F5C4D]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prof-email" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                        Adresse e-mail
                      </label>
                      <input
                        id="prof-email"
                        type="email"
                        value={profileForm.email}
                        onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                        placeholder="prenom.nom@association.fr"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] outline-none focus:border-[#0F5C4D]"
                      />
                    </div>
                  </div>
                </div>

                {/* Coordonnées bancaires */}
                <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                  <div className="md:col-span-4">
                    <h2 className="text-sm font-semibold text-[#121714]">Virement SEPA</h2>
                    <p className="text-xs text-[#717E77] mt-1 leading-relaxed">
                      Utilisé uniquement pour le remboursement de vos notes validées.
                    </p>
                  </div>
                  <div className="md:col-span-8 space-y-4">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="prof-iban" className="block text-xs font-medium text-[#4B5751]">
                          IBAN
                        </label>
                        {getIbanStatus(profileForm.iban) === 'valid' && (
                          <span className="text-[11px] font-medium text-[#0F5C4D]">Format valide</span>
                        )}
                        {getIbanStatus(profileForm.iban) === 'incomplete' && (
                          <span className="text-[11px] font-medium text-[#8A4B08]">Format incomplet</span>
                        )}
                      </div>
                      <input
                        id="prof-iban"
                        type="text"
                        value={profileForm.iban}
                        onChange={(e) => setProfileForm({ ...profileForm, iban: formatIBAN(e.target.value) })}
                        placeholder="FR76 3000 6000 0112 3456 7890 189"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#121714]/14 font-mono text-sm bg-white text-[#121714] outline-none focus:border-[#0F5C4D]"
                      />
                    </div>

                    <div>
                      <label htmlFor="prof-cv" className="block text-xs font-medium text-[#4B5751] mb-1.5">
                        Puissance fiscale par défaut (indemnités kilométriques)
                      </label>
                      <select
                        id="prof-cv"
                        value={profileForm.defaultCv}
                        onChange={(e) => setProfileForm({ ...profileForm, defaultCv: e.target.value })}
                        className="w-full sm:w-52 px-3.5 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white text-[#121714] outline-none focus:border-[#0F5C4D]"
                      >
                        <option value="3">3 CV ({settings.ikRates['3']} €/km)</option>
                        <option value="4">4 CV ({settings.ikRates['4']} €/km)</option>
                        <option value="5">5 CV ({settings.ikRates['5']} €/km)</option>
                        <option value="6">6 CV ({settings.ikRates['6']} €/km)</option>
                        <option value="7">7 CV et + ({settings.ikRates['7']} €/km)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Action */}
                <div className="px-6 py-4 bg-[#F6F7F5] rounded-b-2xl flex items-center justify-between gap-3">
                  {requiresUserLogin && user ? (
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="af-press px-3.5 py-2 rounded-xl border border-[#121714]/12 bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] text-[#B42318] text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Se déconnecter
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    className="af-press af-btn-primary px-5 py-2.5 rounded-xl bg-[#0F5C4D] text-white text-sm font-medium shadow-sm"
                  >
                    Enregistrer le profil
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ==================== VUE TRÉSORIER : CONTRÔLE & EXPORTS ==================== */}
          {roleView === 'treasurer' && activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Header + Actions Export */}
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <h1 className="af-heading text-2xl font-semibold text-[#121714]">Contrôle trésorier</h1>
                  <p className="text-sm text-[#4B5751] mt-1">
                    Vérifiez les justificatifs, validez les dépenses et exportez le journal.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      downloadExcelCSV(filteredTreasurerExpenses, membersMap, settings.associationName);
                      addToast('Fichier Excel (.csv) téléchargé.', 'success');
                    }}
                    className="af-press af-btn-primary inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0F5C4D] text-white text-xs font-medium shadow-sm"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Exporter Excel (.csv)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await copyGoogleSheetsTSV(filteredTreasurerExpenses, membersMap);
                        addToast('Tableau copié. Collez-le (Ctrl+V) dans Google Sheets.', 'success');
                      } catch {
                        addToast('Accès au presse-papiers refusé par le navigateur.', 'error');
                      }
                    }}
                    className="af-press af-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white text-[#121714] border border-[#121714]/14 text-xs font-medium"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#0F5C4D]" /> Copier pour Sheets
                  </button>
                </div>
              </div>

              {/* Bandeau financier trésorerie unifié (cliquable pour filtrer) */}
              <div className="af-surface rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#121714]/8 overflow-hidden">
                {[
                  {
                    key: 'soumise',
                    label: 'À valider',
                    amount: treasurerStats.toValidateAmt,
                    sub: `${treasurerStats.toValidateCount} justificatif${treasurerStats.toValidateCount > 1 ? 's' : ''} en attente`,
                    dot: 'bg-[#D98218]',
                    tone: 'text-[#121714]'
                  },
                  {
                    key: 'validee',
                    label: 'Validé à virer',
                    amount: treasurerStats.toTransferAmt,
                    sub: `${groupedTransfers.length} membre${groupedTransfers.length > 1 ? 's' : ''} à rembourser`,
                    dot: 'bg-[#2563EB]',
                    tone: 'text-[#121714]'
                  },
                  {
                    key: 'remboursee',
                    label: 'Total remboursé',
                    amount: treasurerStats.reimbursedAmt,
                    sub: `${treasurerStats.reimbursedCount} note${treasurerStats.reimbursedCount > 1 ? 's' : ''} clôturée${treasurerStats.reimbursedCount > 1 ? 's' : ''}`,
                    dot: 'bg-[#108A72]',
                    tone: 'text-[#0F5C4D]'
                  }
                ].map((kpi) => {
                  const active = statusFilter === kpi.key;
                  return (
                    <button
                      key={kpi.key}
                      type="button"
                      onClick={() => setStatusFilter((cur) => (cur === kpi.key ? 'all' : kpi.key))}
                      className={`text-left p-5 transition-colors ${
                        active ? 'bg-[#F2F7F5]' : 'bg-white hover:bg-[#FAFBF9]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-[#4B5751]">
                          <span className={`w-2 h-2 rounded-full ${kpi.dot}`} />
                          {kpi.label}
                        </span>
                        {active && (
                          <span className="text-[11px] font-medium text-[#0F5C4D]">Filtré</span>
                        )}
                      </div>
                      <p className={`af-nums text-2xl font-semibold mt-2 tracking-tight ${kpi.tone}`}>
                        {formatEuro(kpi.amount)}
                      </p>
                      <p className="af-nums text-xs text-[#717E77] mt-1">{kpi.sub}</p>
                    </button>
                  );
                })}
              </div>

              {/* Barre de recherche & filtres */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-[#717E77] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher membre, commerçant, catégorie..."
                    className="w-full pl-9 pr-8 py-2 rounded-xl border border-[#121714]/12 bg-white text-sm text-[#121714] placeholder:text-[#96A29B] outline-none focus:border-[#0F5C4D]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Effacer la recherche"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#717E77] hover:text-[#121714]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filtrer par statut"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-[#121714]/12 bg-white text-xs font-medium text-[#121714] outline-none focus:border-[#0F5C4D]"
                  >
                    <option value="all">Tous les statuts</option>
                    <option value="soumise">À valider</option>
                    <option value="validee">Validées (à virer)</option>
                    <option value="remboursee">Remboursées</option>
                    <option value="refusee">Refusées</option>
                  </select>

                  <select
                    aria-label="Filtrer par projet"
                    value={projectFilter}
                    onChange={(e) => setProjectFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-[#121714]/12 bg-white text-xs font-medium text-[#121714] outline-none focus:border-[#0F5C4D]"
                  >
                    <option value="all">Tous les projets</option>
                    {settings.projects.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>

                  {(statusFilter !== 'all' || projectFilter !== 'all' || searchQuery) && (
                    <button
                      type="button"
                      onClick={() => { setStatusFilter('all'); setProjectFilter('all'); setSearchQuery(''); }}
                      className="text-xs font-medium text-[#0F5C4D] hover:underline px-1.5"
                    >
                      Réinitialiser
                    </button>
                  )}
                </div>
              </div>

              {/* Tableau (Desktop) & Liste structurée (Mobile) */}
              {filteredTreasurerExpenses.length === 0 ? (
                <div className="af-surface rounded-2xl p-12 text-center space-y-3">
                  <p className="text-sm font-semibold text-[#121714]">
                    {expenses.length === 0 ? 'Aucune dépense enregistrée' : 'Aucun résultat pour ces filtres'}
                  </p>
                  <p className="text-xs text-[#717E77] max-w-sm mx-auto">
                    {expenses.length === 0
                      ? 'Chargez un jeu de démonstration pour tester le contrôle des justificatifs et les virements groupés.'
                      : 'Modifiez vos critères de recherche ou réinitialisez les filtres.'}
                  </p>
                  {showDemoTools && expenses.length === 0 && (
                    <button
                      type="button"
                      onClick={handleLoadDemoData}
                      className="af-press af-btn-secondary mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#121714]/14 text-[#121714] text-xs font-medium"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#0F5C4D]" /> Charger 5 exemples de démo
                    </button>
                  )}
                </div>
              ) : (
                <div className="af-surface rounded-2xl overflow-hidden">
                  {/* Vue Desktop Table */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F6F7F5] border-b border-[#121714]/8 text-xs font-medium text-[#4B5751]">
                          <th className="py-3 px-5">Date</th>
                          <th className="py-3 px-4">Membre</th>
                          <th className="py-3 px-4">Commerçant / Projet</th>
                          <th className="py-3 px-4 text-right">Montant</th>
                          <th className="py-3 px-4">Statut</th>
                          <th className="py-3 px-5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#121714]/6 text-sm">
                        {filteredTreasurerExpenses.map((exp) => (
                          <tr
                            key={exp.id}
                            onClick={() => setInspectedExpense(exp)}
                            className="af-row-interactive cursor-pointer"
                          >
                            <td className="af-nums py-3.5 px-5 whitespace-nowrap text-[#4B5751] text-xs">
                              {formatDateFR(exp.date)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                <span className="w-7 h-7 rounded-full bg-[#ECEEEB] text-[#4B5751] text-[11px] font-semibold flex items-center justify-center shrink-0">
                                  {getInitials(exp.memberName)}
                                </span>
                                <span className="font-medium text-[#121714]">{exp.memberName || 'Membre'}</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                {exp.type === 'ik' ? (
                                  <Car className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0" />
                                ) : (
                                  <Receipt className="w-3.5 h-3.5 text-[#717E77] shrink-0" />
                                )}
                                <span className="font-medium text-[#121714]">{exp.merchant}</span>
                              </div>
                              <div className="text-xs text-[#717E77] mt-0.5 pl-5.5">
                                {exp.category} · {exp.project}
                              </div>
                            </td>
                            <td className="af-nums py-3.5 px-4 text-right font-semibold text-[#121714] whitespace-nowrap">
                              {formatEuro(exp.amount)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <StatusBadge status={exp.status} />
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              <span className="text-xs font-medium text-[#0F5C4D] inline-flex items-center gap-1">
                                {exp.status === 'soumise' ? 'Contrôler' : 'Voir'}
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Vue Mobile / Tablette Liste */}
                  <div className="lg:hidden divide-y divide-[#121714]/8">
                    {filteredTreasurerExpenses.map((exp) => (
                      <div
                        key={exp.id}
                        onClick={() => setInspectedExpense(exp)}
                        className="af-row-interactive p-4 cursor-pointer flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[#121714] truncate">
                              {exp.merchant}
                            </span>
                          </div>
                          <p className="text-xs text-[#4B5751]">
                            {exp.memberName || 'Membre'} · <span className="af-nums">{formatDateFR(exp.date)}</span>
                          </p>
                          <p className="text-xs text-[#717E77]">
                            {exp.category} · {exp.project}
                          </p>
                        </div>
                        <div className="text-right shrink-0 space-y-1.5 flex flex-col items-end">
                          <span className="af-nums text-sm font-semibold text-[#121714]">
                            {formatEuro(exp.amount)}
                          </span>
                          <StatusBadge status={exp.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== VUE TRÉSORIER : VIREMENTS GROUPÉS ==================== */}
          {roleView === 'treasurer' && activeTab === 'transfers' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h1 className="af-heading text-2xl font-semibold text-[#121714]">Virements groupés</h1>
                  <p className="text-sm text-[#4B5751] mt-1">
                    Notes validées cumulées par membre pour un virement SEPA unique.
                  </p>
                </div>
                {groupedTransfers.length > 0 && (
                  <div className="px-4 py-2 rounded-xl bg-white border border-[#121714]/10 text-right">
                    <span className="text-[11px] text-[#717E77] block">Total à virer</span>
                    <span className="af-nums text-lg font-semibold text-[#0F5C4D]">
                      {formatEuro(totalPendingTransferAmount)}
                    </span>
                  </div>
                )}
              </div>

              {groupedTransfers.length === 0 ? (
                <div className="af-surface rounded-2xl p-12 text-center space-y-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-[#E9F3F0] text-[#0F5C4D] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <h2 className="text-base font-semibold text-[#121714]">Aucun virement en attente</h2>
                  <p className="text-sm text-[#4B5751] max-w-sm mx-auto">
                    Toutes les notes validées ont été remboursées. Validez de nouvelles notes dans l’onglet Contrôle pour préparer le prochain lot.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {groupedTransfers.map((g) => (
                    <div key={g.memberId} className="af-surface rounded-2xl overflow-hidden">
                      {/* En-tête ordre de virement */}
                      <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#121714]/8">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-[#E9F3F0] text-[#0F5C4D] font-semibold text-xs flex items-center justify-center shrink-0">
                            {getInitials(g.memberName)}
                          </div>
                          <div>
                            <h2 className="text-base font-semibold text-[#121714]">{g.memberName}</h2>
                            <p className="af-nums text-xs text-[#717E77]">
                              {g.expenses.length} note{g.expenses.length > 1 ? 's' : ''} validée{g.expenses.length > 1 ? 's' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 self-start sm:self-auto">
                          <span className="af-nums text-2xl font-semibold text-[#121714] tracking-tight">
                            {formatEuro(g.total)}
                          </span>
                          <CopyButton
                            value={formatEuroPlain(g.total)}
                            label="Montant"
                            compact
                            onCopied={() => addToast('Montant copié.', 'success')}
                          />
                        </div>
                      </div>

                      {/* IBAN + Liste des notes incluses */}
                      <div className="p-5 space-y-4">
                        <div className="p-3.5 rounded-xl bg-[#F6F7F5] border border-[#121714]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <span className="text-[11px] font-medium text-[#717E77] block">
                              IBAN du bénéficiaire
                            </span>
                            {g.iban ? (
                              <span className="font-mono text-xs sm:text-sm font-medium text-[#121714] block truncate mt-0.5">
                                {g.iban}
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-[#8A4B08] inline-flex items-center gap-1.5 mt-0.5">
                                <AlertTriangle className="w-3.5 h-3.5" /> IBAN manquant dans le profil du membre
                              </span>
                            )}
                          </div>
                          {g.iban && (
                            <CopyButton
                              value={g.iban.replace(/\s/g, '')}
                              label="Copier l’IBAN"
                              onCopied={() => addToast('IBAN copié.', 'success')}
                            />
                          )}
                        </div>

                        <div className="divide-y divide-[#121714]/6">
                          {g.expenses.map((e) => (
                            <button
                              key={e.id}
                              type="button"
                              onClick={() => setInspectedExpense(e)}
                              className="w-full py-2 flex items-center justify-between gap-3 text-left hover:bg-[#F6F7F5] px-2 -mx-2 rounded-lg"
                            >
                              <span className="text-xs text-[#4B5751] truncate">
                                <span className="af-nums text-[#717E77] mr-2">{formatDateFR(e.date)}</span>
                                <span className="font-medium text-[#121714]">{e.merchant}</span>
                              </span>
                              <span className="af-nums text-xs font-semibold text-[#121714] shrink-0">
                                {formatEuro(e.amount)}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Confirmation */}
                      <div className="px-5 py-3.5 bg-[#F6F7F5] border-t border-[#121714]/8 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            handleMarkMemberReimbursed(
                              g.expenses.map((e) => e.id),
                              g.memberName
                            )
                          }
                          className="af-press af-btn-primary px-4 py-2 rounded-xl bg-[#0F5C4D] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 shadow-sm"
                        >
                          <CheckCircle2 className="w-4 h-4" /> Confirmer le virement effectué
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== VUE TRÉSORIER : PARAMÈTRES ==================== */}
          {roleView === 'treasurer' && activeTab === 'settings' && (
            <div className="max-w-3xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h1 className="af-heading text-2xl font-semibold text-[#121714]">Paramètres de l’association</h1>
                  <p className="text-sm text-[#4B5751] mt-1">
                    Personnalisez les catégories, les projets analytiques et le barème kilométrique.
                  </p>
                </div>
                {showDemoTools && (
                  <button
                    type="button"
                    onClick={handleLoadDemoData}
                    className="af-press af-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#121714]/14 text-[#121714] text-xs font-medium self-start sm:self-auto"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#0F5C4D]" /> Ajouter 5 notes de démo
                  </button>
                )}
              </div>

              <div className="af-surface rounded-2xl divide-y divide-[#121714]/8">
                {/* Nom de l'association */}
                <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                  <div className="md:col-span-4">
                    <h2 className="text-sm font-semibold text-[#121714]">Association</h2>
                    <p className="text-xs text-[#717E77] mt-1 leading-relaxed">
                      Affiché dans l’interface et utilisé pour nommer les exports Excel.
                    </p>
                  </div>
                  <div className="md:col-span-8 flex items-center self-start gap-2">
                    <div className="relative flex-1">
                      <Building2 className="w-4 h-4 text-[#717E77] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={assocNameDraft}
                        onChange={(e) => setAssocNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && assocNameDraft.trim()) {
                            handleSaveSettings({ ...settings, associationName: assocNameDraft.trim() });
                          }
                        }}
                        className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#121714]/14 text-sm bg-white outline-none focus:border-[#0F5C4D]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assocNameDraft.trim()) return;
                        handleSaveSettings({ ...settings, associationName: assocNameDraft.trim() });
                      }}
                      className="af-press af-btn-primary px-4 py-2.5 rounded-xl bg-[#0F5C4D] text-white text-xs font-medium shrink-0"
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>

                {/* Catégories */}
                <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                  <div className="md:col-span-4">
                    <h2 className="text-sm font-semibold text-[#121714]">Catégories</h2>
                    <p className="text-xs text-[#717E77] mt-1 leading-relaxed">
                      Proposées dans le formulaire et utilisées par l’analyse IA des tickets.
                    </p>
                  </div>
                  <div className="md:col-span-8 space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {settings.categories.map((cat) => (
                        <span
                          key={cat}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F2F4F2] border border-[#121714]/8 text-[#121714] text-xs font-medium"
                        >
                          {cat}
                          <button
                            type="button"
                            aria-label={`Supprimer ${cat}`}
                            onClick={() =>
                              handleSaveSettings({
                                ...settings,
                                categories: settings.categories.filter((c) => c !== cat)
                              })
                            }
                            className="text-[#717E77] hover:text-[#B42318]"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newCat.trim() || settings.categories.includes(newCat.trim())) return;
                        handleSaveSettings({
                          ...settings,
                          categories: [...settings.categories, newCat.trim()]
                        });
                        setNewCat('');
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={newCat}
                        onChange={(e) => setNewCat(e.target.value)}
                        placeholder="Nouvelle catégorie..."
                        className="flex-1 px-3 py-2 rounded-xl border border-[#121714]/14 text-sm bg-white outline-none focus:border-[#0F5C4D]"
                      />
                      <button
                        type="submit"
                        className="af-press af-btn-secondary px-4 py-2 rounded-xl border border-[#121714]/14 bg-white text-[#121714] text-xs font-medium"
                      >
                        Ajouter
                      </button>
                    </form>
                  </div>
                </div>

                {/* Projets / Événements */}
                <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                  <div className="md:col-span-4">
                    <h2 className="text-sm font-semibold text-[#121714]">Projets et événements</h2>
                    <p className="text-xs text-[#717E77] mt-1 leading-relaxed">
                      Permet de ventiler les dépenses par budget ou manifestation.
                    </p>
                  </div>
                  <div className="md:col-span-8 space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {settings.projects.map((p) => (
                        <span
                          key={p}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E9F3F0] border border-[#B8DDD3] text-[#0F5C4D] text-xs font-medium"
                        >
                          {p}
                          <button
                            type="button"
                            aria-label={`Supprimer ${p}`}
                            onClick={() =>
                              handleSaveSettings({
                                ...settings,
                                projects: settings.projects.filter((x) => x !== p)
                              })
                            }
                            className="text-[#0F5C4D]/65 hover:text-[#B42318]"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newProj.trim() || settings.projects.includes(newProj.trim())) return;
                        handleSaveSettings({
                          ...settings,
                          projects: [...settings.projects, newProj.trim()]
                        });
                        setNewProj('');
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={newProj}
                        onChange={(e) => setNewProj(e.target.value)}
                        placeholder="Nouveau projet ou événement..."
                        className="flex-1 px-3 py-2 rounded-xl border border-[#121714]/14 text-sm bg-white outline-none focus:border-[#0F5C4D]"
                      />
                      <button
                        type="submit"
                        className="af-press af-btn-secondary px-4 py-2 rounded-xl border border-[#121714]/14 bg-white text-[#121714] text-xs font-medium"
                      >
                        Ajouter
                      </button>
                    </form>
                  </div>
                </div>

                {/* Barème IK */}
                <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                  <div className="md:col-span-4">
                    <h2 className="text-sm font-semibold text-[#121714]">Barème kilométrique</h2>
                    <p className="text-xs text-[#717E77] mt-1 leading-relaxed">
                      Tarif appliqué par kilomètre selon la puissance fiscale (€/km).
                    </p>
                  </div>
                  <div className="md:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {['3', '4', '5', '6', '7'].map((cv) => (
                      <div
                        key={cv}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#F6F7F5] border border-[#121714]/8"
                      >
                        <span className="text-xs font-medium text-[#4B5751] whitespace-nowrap">
                          {cv === '7' ? '7+ CV' : `${cv} CV`}
                        </span>
                        <input
                          type="number"
                          step="0.001"
                          aria-label={`Tarif ${cv} CV`}
                          value={settings.ikRates[cv]}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            handleSaveSettings(
                              { ...settings, ikRates: { ...settings.ikRates, [cv]: val } },
                              ''
                            );
                          }}
                          onBlur={() => addToast('Barème kilométrique mis à jour.', 'success')}
                          className="af-nums w-[76px] px-2 py-1 rounded-lg border border-[#121714]/14 text-xs font-semibold text-right bg-white text-[#121714] outline-none focus:border-[#0F5C4D]"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Smart Scan IA hybride (OpenRouter Vision gratuit multilingue + secours OCR local FR/EN/DE) */}
                <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                  <div className="md:col-span-4">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-[#121714]">Smart Scan IA</h2>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                          settings.openRouterApiKey
                            ? 'bg-[#E9F3F0] text-[#0F5C4D] border-[#B8DDD3]'
                            : 'bg-[#F2F4F2] text-[#4B5751] border-[#121714]/10'
                        }`}
                      >
                        {settings.openRouterApiKey ? 'IA Vision active' : 'OCR local (FR/EN/DE)'}
                      </span>
                    </div>
                    <p className="text-xs text-[#717E77] mt-1 leading-relaxed">
                      IA Vision multilingue gratuite via OpenRouter (stockée uniquement dans Firebase). En l’absence de clé, l’OCR local prend le relais.
                    </p>
                  </div>
                  <div className="md:col-span-8 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <KeyRound className="w-4 h-4 text-[#717E77] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showOpenRouterKey ? 'text' : 'password'}
                          value={openRouterKeyDraft}
                          onChange={(e) => setOpenRouterKeyDraft(e.target.value)}
                          placeholder="sk-or-v1-..."
                          autoComplete="off"
                          className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-[#121714]/14 font-mono text-xs bg-white text-[#121714] outline-none focus:border-[#0F5C4D]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowOpenRouterKey((v) => !v)}
                          aria-label={showOpenRouterKey ? 'Masquer la clé' : 'Afficher la clé'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#717E77] hover:text-[#121714]"
                        >
                          {showOpenRouterKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={testingOpenRouterKey || !openRouterKeyDraft.trim()}
                        onClick={async () => {
                          setTestingOpenRouterKey(true);
                          try {
                            const modelUsed = await testOpenRouterKey(openRouterKeyDraft);
                            addToast(`IA Vision opérationnelle (${modelUsed}).`, 'success');
                          } catch (err) {
                            addToast(err?.message || 'Test OpenRouter échoué.', 'error');
                          } finally {
                            setTestingOpenRouterKey(false);
                          }
                        }}
                        className="af-press af-btn-secondary px-3.5 py-2.5 rounded-xl border border-[#121714]/14 bg-white text-[#121714] text-xs font-medium shrink-0 disabled:opacity-50"
                      >
                        {testingOpenRouterKey ? 'Test...' : 'Tester'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleSaveSettings(
                            { ...settings, openRouterApiKey: openRouterKeyDraft.trim() },
                            openRouterKeyDraft.trim()
                              ? 'Clé OpenRouter enregistrée dans Firebase.'
                              : 'Clé retirée : retour à l’OCR local.'
                          )
                        }
                        className="af-press af-btn-primary px-4 py-2.5 rounded-xl bg-[#0F5C4D] text-white text-xs font-medium shrink-0"
                      >
                        Enregistrer
                      </button>
                    </div>
                    <p className="text-[11px] text-[#717E77] leading-relaxed">
                      Créez une clé gratuite (sans carte bancaire) sur <span className="font-mono text-[#4B5751]">openrouter.ai/keys</span> (~50 scans IA/jour). Comprend toutes les langues (FR, EN, DE, ES…).
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ================================================================
          BARRE DE NAVIGATION BASSE MOBILE TRANSLUCIDE
      ================================================================ */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden af-glass-white fixed bottom-0 inset-x-0 border-t border-[#121714]/10 px-4 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] flex items-center justify-around z-30"
      >
        {roleView === 'member' ? (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`af-press flex flex-col items-center gap-1 min-w-[68px] py-1 text-[11px] font-medium ${
                activeTab === 'dashboard' ? 'text-[#0F5C4D]' : 'text-[#717E77]'
              }`}
            >
              <LayoutDashboard className="w-5 h-5" />
              <span>Dépenses</span>
            </button>

            <button
              type="button"
              onClick={() => { setEditingExpense(null); setIsFormOpen(true); }}
              className="af-press af-btn-primary px-5 py-2.5 rounded-full bg-[#0F5C4D] text-white text-xs font-semibold shadow-md inline-flex items-center gap-1.5"
              aria-label="Nouvelle note de frais"
            >
              <Plus className="w-4 h-4" /> Nouvelle note
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`af-press relative flex flex-col items-center gap-1 min-w-[68px] py-1 text-[11px] font-medium ${
                activeTab === 'profile' ? 'text-[#0F5C4D]' : 'text-[#717E77]'
              }`}
            >
              <User className="w-5 h-5" />
              <span>Profil</span>
              {ibanState !== 'valid' && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#D98218] absolute top-1 right-4" />
              )}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`af-press relative flex flex-col items-center gap-1 min-w-[76px] py-1 text-[11px] font-medium ${
                activeTab === 'dashboard' ? 'text-[#0F5C4D]' : 'text-[#717E77]'
              }`}
            >
              <LayoutDashboard className="w-5 h-5" />
              <span>Contrôle</span>
              {treasurerStats.toValidateCount > 0 && (
                <span className="af-nums absolute top-0.5 right-3 px-1.5 rounded-full text-[9px] font-semibold bg-[#D98218] text-white">
                  {treasurerStats.toValidateCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('transfers')}
              className={`af-press relative flex flex-col items-center gap-1 min-w-[76px] py-1 text-[11px] font-medium ${
                activeTab === 'transfers' ? 'text-[#0F5C4D]' : 'text-[#717E77]'
              }`}
            >
              <CreditCard className="w-5 h-5" />
              <span>Virements</span>
              {groupedTransfers.length > 0 && (
                <span className="af-nums absolute top-0.5 right-3 px-1.5 rounded-full text-[9px] font-semibold bg-[#2563EB] text-white">
                  {groupedTransfers.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`af-press flex flex-col items-center gap-1 min-w-[76px] py-1 text-[11px] font-medium ${
                activeTab === 'settings' ? 'text-[#0F5C4D]' : 'text-[#717E77]'
              }`}
            >
              <Settings className="w-5 h-5" />
              <span>Paramètres</span>
            </button>
          </>
        )}
      </nav>

      {/* Tiroir de saisie */}
      <ExpenseFormSheet
        isOpen={isFormOpen}
        onClose={() => { setIsFormOpen(false); setEditingExpense(null); }}
        initialExpense={editingExpense}
        settings={settings}
        currentMember={currentMember}
        onSave={handleSaveExpense}
        addToast={addToast}
      />

      {/* Tiroir d'inspection (Trésorier & Membre) */}
      <ExpenseInspectorDrawer
        expense={liveInspectedExpense}
        queue={roleView === 'treasurer' ? filteredTreasurerExpenses : filteredMemberExpenses}
        member={liveInspectedExpense ? membersMap[liveInspectedExpense.memberId] : null}
        mode={roleView}
        onClose={() => setInspectedExpense(null)}
        onSelectExpense={(nextExp) => setInspectedExpense(nextExp)}
        onUpdateStatus={handleUpdateStatus}
        onEditExpense={(exp) => { setEditingExpense(exp); setIsFormOpen(true); }}
        onDeleteExpense={handleDeleteExpense}
        addToast={addToast}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AssoFraisContent />
    </ErrorBoundary>
  );
}
