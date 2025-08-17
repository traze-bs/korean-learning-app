// App.tsx — Korean Learning App (for English speakers)
// Framework: Expo + React Native (TypeScript)
// -------------------------------------------
// Quick Start
// 1) Install Node.js LTS.
// 2) npm i -g expo-cli (optional with new Expo)
// 3) npx create-expo-app korean-learner --template
// 4) Replace the generated App.tsx with this file's contents.
// 5) Install deps:
//    npm i @react-native-async-storage/async-storage
//    npx expo install expo-speech
// 6) Start: npx expo start
// 7) Open on iOS/Android (Expo Go) or run an emulator.
//
// Notes
// - This is a single-file MVP with: Hangul primer, flashcards w/ spaced repetition (SM-2–style),
//   quizzes, TTS audio, and local progress persistence.
// - All data is mock/sample; extend LESSONS and VOCAB to grow content.
// - Safe to eject into a full project structure later (navigation, theming, API, etc.).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SafeAreaView, View, Text, TouchableOpacity, FlatList, StyleSheet, StatusBar, TextInput, Alert, Platform, ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';

// -------------------- Types --------------------

type HangulItem = {
  char: string;
  name: string; // English name
  roman: string; // romanization
  tip?: string;
};

type Vocab = {
  id: string;
  ko: string;
  en: string;
  roman?: string;
  lesson?: string;
};

type SRSCard = {
  id: string; // same as vocab.id
  due: number; // timestamp
  interval: number; // days
  ease: number; // SM-2 ease factor
  reps: number; // successful reviews
};

// -------------------- Sample Data --------------------

const CONSONANTS: HangulItem[] = [
  { char: 'ㄱ', name: 'giyeok', roman: 'g/k', tip: 'Like g in “go”; at end, closer to k.' },
  { char: 'ㄴ', name: 'nieun', roman: 'n' },
  { char: 'ㄷ', name: 'digeut', roman: 'd/t', tip: 'Like d in “dog”; final sounds like t.' },
  { char: 'ㄹ', name: 'rieul', roman: 'r/l', tip: 'Flapped r; final often l.' },
  { char: 'ㅁ', name: 'mieum', roman: 'm' },
  { char: 'ㅂ', name: 'bieup', roman: 'b/p' },
  { char: 'ㅅ', name: 'siot', roman: 's' },
  { char: 'ㅇ', name: 'ieung', roman: 'ng/∅', tip: 'Silent before a vowel; ng at end.' },
  { char: 'ㅈ', name: 'jieut', roman: 'j' },
  { char: 'ㅊ', name: 'chieut', roman: 'ch' },
  { char: 'ㅋ', name: 'kieuk', roman: 'k' },
  { char: 'ㅌ', name: 'tieut', roman: 't' },
  { char: 'ㅍ', name: 'pieup', roman: 'p' },
  { char: 'ㅎ', name: 'hieut', roman: 'h' },
];

const VOWELS: HangulItem[] = [
  { char: 'ㅏ', name: 'a', roman: 'a', tip: 'Like a in “father”.' },
  { char: 'ㅑ', name: 'ya', roman: 'ya' },
  { char: 'ㅓ', name: 'eo', roman: 'uh', tip: 'Like uh in “sun”.' },
  { char: 'ㅕ', name: 'yeo', roman: 'yuh' },
  { char: 'ㅗ', name: 'o', roman: 'oh' },
  { char: 'ㅛ', name: 'yo', roman: 'yo' },
  { char: 'ㅜ', name: 'u', roman: 'oo' },
  { char: 'ㅠ', name: 'yu', roman: 'yoo' },
  { char: 'ㅡ', name: 'eu', roman: 'eu', tip: 'Unrounded close back; keep lips spread.' },
  { char: 'ㅣ', name: 'i', roman: 'ee' },
  { char: 'ㅐ', name: 'ae', roman: 'ae' },
  { char: 'ㅔ', name: 'e', roman: 'e' },
];

const VOCAB: Vocab[] = [
  { id: '1', ko: '안녕하세요', en: 'Hello', roman: 'annyeonghaseyo', lesson: 'Greetings' },
  { id: '2', ko: '감사합니다', en: 'Thank you', roman: 'gamsahamnida', lesson: 'Greetings' },
  { id: '3', ko: '네', en: 'Yes', roman: 'ne', lesson: 'Basics' },
  { id: '4', ko: '아니요', en: 'No', roman: 'aniyo', lesson: 'Basics' },
  { id: '5', ko: '물', en: 'Water', roman: 'mul', lesson: 'Food & Drink' },
  { id: '6', ko: '맛있어요', en: 'It is delicious', roman: 'masisseoyo', lesson: 'Food & Drink' },
  { id: '7', ko: '어디예요?', en: 'Where is it?', roman: 'eodiyeyo?', lesson: 'Travel' },
  { id: '8', ko: '얼마예요?', en: 'How much is it?', roman: 'eolmayeyo?', lesson: 'Shopping' },
  { id: '9', ko: '화장실', en: 'Restroom', roman: 'hwajangsil', lesson: 'Travel' },
  { id: '10', ko: '사랑', en: 'Love', roman: 'sarang', lesson: 'People' },
];

// -------------------- Utilities --------------------

const STORAGE_KEYS = {
  SRS: 'srs_state_v1',
  SETTINGS: 'settings_v1',
};

function now(): number { return Date.now(); }
function days(n: number): number { return Math.round(n * 24 * 60 * 60 * 1000); }

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickN<T>(arr: T[], n: number, excludeIndex?: number): T[] {
  const copy = arr.slice();
  if (excludeIndex != null) copy.splice(excludeIndex, 1);
  return shuffle(copy).slice(0, n);
}

// Simplified SM-2 update
function updateSRS(card: SRSCard, quality: 0 | 1 | 2 | 3) : SRSCard {
  // quality: 0 Again, 1 Hard, 2 Good, 3 Easy
  let { ease, interval, reps } = card;
  if (quality < 2) {
    reps = 0;
    interval = 0;
  } else {
    reps += 1;
    if (reps === 1) interval = 1; // 1 day
    else if (reps === 2) interval = 3; // 3 days
    else interval = Math.max(1, Math.round(interval * ease));
  }
  // Ease factor update
  ease = Math.max(1.3, ease + (0.1 - (3 - quality) * (0.08 + (3 - quality) * 0.02)));
  const due = now() + days(interval);
  return { ...card, ease, interval, reps, due };
}

// -------------------- Hooks: Persistence --------------------

function useAsyncState<T>(key: string, initial: T) {
  const [state, setState] = useState<T>(initial);
  const loadedRef = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(key);
        if (raw) setState(JSON.parse(raw));
      } catch (e) {
        console.warn('Failed to load', key, e);
      } finally {
        loadedRef.current = true;
      }
    })();
  }, [key]);

  useEffect(() => {
    if (!loadedRef.current) return;
    (async () => {
      try { await AsyncStorage.setItem(key, JSON.stringify(state)); }
      catch (e) { console.warn('Failed to save', key, e); }
    })();
  }, [key, state]);

  return [state, setState] as const;
}

// -------------------- App --------------------

type TabKey = 'Learn' | 'Review' | 'Quiz' | 'Settings';

export default function App() {
  const [tab, setTab] = useState<TabKey>('Learn');
  const [settings, setSettings] = useAsyncState(STORAGE_KEYS.SETTINGS, {
    showRomanization: true,
    autoSpeakKorean: true,
    dailyGoal: 15, // cards per day
  });

  const [srs, setSrs] = useAsyncState<{ [id: string]: SRSCard }>(STORAGE_KEYS.SRS, {});

  // Ensure an SRS card exists for each vocab
  useEffect(() => {
    const next = { ...srs };
    VOCAB.forEach(v => {
      if (!next[v.id]) {
        next[v.id] = { id: v.id, due: now(), interval: 0, ease: 2.5, reps: 0 };
      }
    });
    setSrs(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dueCards = useMemo(() => {
    const d = now();
    return VOCAB.filter(v => srs[v.id] && srs[v.id].due <= d);
  }, [srs]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={Platform.OS === 'ios' ? 'dark-content' : 'light-content'} />
      <Header />
      <View style={styles.content}>
        {tab === 'Learn' && <LearnScreen settings={settings} />}
        {tab === 'Review' && (
          <ReviewScreen
            due={dueCards}
            srs={srs}
            onRate={(id, q) => setSrs(prev => ({ ...prev, [id]: updateSRS(prev[id], q) }))}
            settings={settings}
          />
        )}
        {tab === 'Quiz' && <QuizScreen settings={settings} />}
        {tab === 'Settings' && (
          <SettingsScreen settings={settings} setSettings={setSettings} resetAll={async () => {
            await AsyncStorage.multiRemove([STORAGE_KEYS.SRS, STORAGE_KEYS.SETTINGS]);
            setSrs({});
            setSettings({ showRomanization: true, autoSpeakKorean: true, dailyGoal: 15 });
            Alert.alert('Reset', 'All data reset.');
          }} />
        )}
      </View>
      <TabBar tab={tab} setTab={setTab} dueCount={dueCards.length} />
    </SafeAreaView>
  );
}

// -------------------- UI Components --------------------

function Header() {
  return (
    <View style={styles.header}>
      <Text style={styles.headerTitle}>K-Learn</Text>
      <Text style={styles.headerSubtitle}>Korean made clear, one tap at a time</Text>
    </View>
  );
}

function TabBar({ tab, setTab, dueCount }: { tab: TabKey; setTab: (t: TabKey) => void; dueCount: number; }) {
  const items: { key: TabKey; label: string }[] = [
    { key: 'Learn', label: 'Learn' },
    { key: 'Review', label: `Review${dueCount > 0 ? ` (${dueCount})` : ''}` },
    { key: 'Quiz', label: 'Quiz' },
    { key: 'Settings', label: 'Settings' },
  ];
  return (
    <View style={styles.tabBar}>
      {items.map(i => (
        <TouchableOpacity key={i.key} onPress={() => setTab(i.key)} style={[styles.tabItem, tab === i.key && styles.tabItemActive]}>
          <Text style={[styles.tabText, tab === i.key && styles.tabTextActive]}>{i.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function LearnScreen({ settings }: { settings: any }) {
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
      <Section title="Start with Hangul (Alphabet)">
        <Text style={styles.p}>Mastering Hangul unlocks Korean pronunciation and reading. Tap a character to hear it.</Text>
        <Text style={styles.sectionLabel}>Consonants</Text>
        <HangulGrid items={CONSONANTS} showRoman={settings.showRomanization} />
        <Text style={styles.sectionLabel}>Vowels</Text>
        <HangulGrid items={VOWELS} showRoman={settings.showRomanization} />
      </Section>

      <Section title="Core Travel Phrases">
        <Text style={styles.p}>High-frequency words to get you speaking quickly. Long-press a card to add it to your review queue now.</Text>
        <VocabList showRoman={settings.showRomanization} />
      </Section>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function HangulGrid({ items, showRoman }: { items: HangulItem[]; showRoman: boolean; }) {
  return (
    <View style={styles.grid}>
      {items.map((it) => (
        <TouchableOpacity key={it.char} style={styles.gridItem} onPress={() => Speech.speak(it.char, { language: 'ko-KR' })}>
          <Text style={styles.char}>{it.char}</Text>
          <Text style={styles.small}>{it.name}</Text>
          {showRoman && <Text style={styles.roman}>{it.roman}</Text>}
          {it.tip && <Text style={styles.tip}>{it.tip}</Text>}
        </TouchableOpacity>
      ))}
    </View>
  );
}

function VocabList({ showRoman }: { showRoman: boolean }) {
  return (
    <View>
      {VOCAB.map(v => (
        <TouchableOpacity key={v.id} style={styles.card} onPress={() => Speech.speak(v.ko, { language: 'ko-KR' })} onLongPress={() => Alert.alert('Pro tip', 'This item is already part of your review deck. Completing reviews will schedule it smartly.')}>
          <View style={{ flex: 1 }}>
            <Text style={styles.ko}>{v.ko}</Text>
            {showRoman && <Text style={styles.romanInline}>{v.roman}</Text>}
            <Text style={styles.en}>{v.en}</Text>
          </View>
          <View style={{ justifyContent: 'center' }}>
            <Text style={styles.pill}>{v.lesson}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function ReviewScreen({ due, srs, onRate, settings }: { due: Vocab[]; srs: { [id: string]: SRSCard }; onRate: (id: string, q: 0 | 1 | 2 | 3) => void; settings: any; }) {
  const [index, setIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  useEffect(() => { setIndex(0); setShowAnswer(false); }, [due.length]);

  const card = due[index];
  const empty = !card;

  useEffect(() => {
    if (card && settings.autoSpeakKorean) Speech.speak(card.ko, { language: 'ko-KR' });
  }, [card, settings.autoSpeakKorean]);

  if (empty) return (
    <View style={styles.center}>
      <Text style={styles.h2}>🎉 All caught up</Text>
      <Text style={styles.p}>No cards due. Come back later or practice in Quiz.</Text>
    </View>
  );

  const handleRate = (q: 0 | 1 | 2 | 3) => {
    onRate(card.id, q);
    setShowAnswer(false);
    if (index < due.length - 1) setIndex(index + 1);
  };

  return (
    <View>
      <Text style={styles.progress}>{index + 1} / {due.length} due</Text>
      <TouchableOpacity style={styles.revCard} onPress={() => setShowAnswer(!showAnswer)}>
        <Text style={styles.revKo}>{card.ko}</Text>
        {settings.showRomanization && <Text style={styles.romanInline}>{card.roman}</Text>}
        {showAnswer ? (
          <>
            <Text style={styles.revEn}>{card.en}</Text>
            <Text style={styles.small}>Next due: {new Date(srs[card.id].due).toLocaleDateString()}</Text>
          </>
        ) : (
          <Text style={styles.tap}>Tap to reveal meaning</Text>
        )}
      </TouchableOpacity>

      <View style={styles.rateRow}>
        <RateButton label="Again" onPress={() => handleRate(0)} />
        <RateButton label="Hard" onPress={() => handleRate(1)} />
        <RateButton label="Good" onPress={() => handleRate(2)} />
        <RateButton label="Easy" onPress={() => handleRate(3)} />
      </View>
    </View>
  );
}

function RateButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} style={styles.rateBtn}>
      <Text style={styles.rateText}>{label}</Text>
    </TouchableOpacity>
  );
}

function QuizScreen({ settings }: { settings: any }) {
  const [mode, setMode] = useState<'ko2en' | 'en2ko'>('ko2en');
  const [qIndex, setQIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [score, setScore] = useState(0);

  const questions = useMemo(() => shuffle(VOCAB), []);
  const current = questions[qIndex];
  const opts = useMemo(() => {
    const wrongs = pickN(VOCAB, 3, questions.indexOf(current));
    const pool = shuffle([current, ...wrongs]);
    return pool.map(v => ({ id: v.id, label: mode === 'ko2en' ? v.en : v.ko }));
  }, [current, mode, questions]);

  useEffect(() => { if (mode === 'en2ko' && current) Speech.speak(current.ko, { language: 'ko-KR' }); }, [current, mode]);

  if (!current) return null;

  const prompt = mode === 'ko2en' ? current.ko : current.en;
  const correctId = current.id;

  const choose = (id: string) => {
    setSelected(id);
    if (id === correctId) setScore(s => s + 1);
    setTimeout(() => {
      setSelected(null);
      if (qIndex < questions.length - 1) setQIndex(i => i + 1);
      else Alert.alert('Quiz complete', `Score: ${score + (id === correctId ? 1 : 0)} / ${questions.length}`);
    }, 500);
  };

  return (
    <View>
      <View style={styles.quizHeader}>
        <Text style={styles.h2}>Quiz</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Toggle label="KO→EN" active={mode === 'ko2en'} onPress={() => setMode('ko2en')} />
          <Toggle label="EN→KO" active={mode === 'en2ko'} onPress={() => setMode('en2ko')} />
        </View>
      </View>
      <Text style={styles.prompt}>{prompt}</Text>
      <View>
        {opts.map(o => (
          <TouchableOpacity key={o.id} style={[styles.opt, selected === o.id && styles.optSelected]} onPress={() => choose(o.id)}>
            <Text style={styles.optText}>{o.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.small}>Score: {score}</Text>
    </View>
  );
}

function Toggle({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.toggle, active && styles.toggleActive]}>
      <Text style={[styles.toggleText, active && styles.toggleTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function SettingsScreen({ settings, setSettings, resetAll }: { settings: any; setSettings: (s: any) => void; resetAll: () => void }) {
  const [dailyGoal, setDailyGoal] = useState(String(settings.dailyGoal));
  return (
    <View>
      <Text style={styles.h2}>Settings</Text>
      <View style={styles.rowBetween}>
        <Text style={styles.p}>Show romanization</Text>
        <Toggle label={settings.showRomanization ? 'On' : 'Off'} active={settings.showRomanization} onPress={() => setSettings({ ...settings, showRomanization: !settings.showRomanization })} />
      </View>
      <View style={styles.rowBetween}>
        <Text style={styles.p}>Auto speak Korean</Text>
        <Toggle label={settings.autoSpeakKorean ? 'On' : 'Off'} active={settings.autoSpeakKorean} onPress={() => setSettings({ ...settings, autoSpeakKorean: !settings.autoSpeakKorean })} />
      </View>
      <View style={styles.rowBetween}>
        <Text style={styles.p}>Daily review goal</Text>
        <TextInput
          value={dailyGoal}
          onChangeText={(t) => setDailyGoal(t.replace(/[^0-9]/g, ''))}
          onBlur={() => setSettings({ ...settings, dailyGoal: Math.max(5, Math.min(100, Number(dailyGoal || '15'))) })}
          keyboardType="number-pad"
          style={styles.input}
        />
      </View>
      <TouchableOpacity onPress={resetAll} style={[styles.rateBtn, { marginTop: 16 }]}>
        <Text style={styles.rateText}>Reset all data</Text>
      </TouchableOpacity>
      <Text style={styles.small}>Version 0.1 • Your progress is saved on-device.</Text>
    </View>
  );
}

// -------------------- Styles --------------------

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  header: { padding: 16, backgroundColor: '#0f172a' },
  headerTitle: { color: 'white', fontSize: 28, fontWeight: '800' },
  headerSubtitle: { color: '#cbd5e1', marginTop: 4 },
  content: { flex: 1, backgroundColor: 'white', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16 },
  tabBar: { flexDirection: 'row', backgroundColor: 'white', borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#e2e8f0' },
  tabItem: { flex: 1, padding: 12, alignItems: 'center' },
  tabItemActive: { borderTopWidth: 3, borderTopColor: '#0ea5e9' },
  tabText: { color: '#475569' },
  tabTextActive: { color: '#0ea5e9', fontWeight: '700' },

  section: { marginBottom: 16 },
  sectionTitle: { fontSize: 22, fontWeight: '800', marginBottom: 8, color: '#0f172a' },
  sectionLabel: { fontSize: 16, fontWeight: '700', marginVertical: 8, color: '#334155' },
  p: { color: '#334155', marginBottom: 8 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridItem: { width: '31%', backgroundColor: '#f8fafc', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  char: { fontSize: 28, fontWeight: '800', color: '#0f172a' },
  roman: { color: '#475569', marginTop: 2 },
  tip: { color: '#64748b', fontSize: 12, marginTop: 4 },
  small: { color: '#64748b', fontSize: 12 },

  card: { flexDirection: 'row', gap: 12, backgroundColor: '#f8fafc', padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 8 },
  ko: { fontSize: 20, fontWeight: '700', color: '#0f172a' },
  romanInline: { color: '#475569', marginTop: 2 },
  en: { color: '#0f172a', marginTop: 4 },
  pill: { backgroundColor: '#e0f2fe', color: '#0369a1', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 999, overflow: 'hidden' },

  center: { alignItems: 'center', padding: 32 },
  h2: { fontSize: 20, fontWeight: '800', color: '#0f172a', marginBottom: 8 },
  progress: { color: '#64748b', marginBottom: 8 },
  revCard: { backgroundColor: '#f1f5f9', padding: 24, borderRadius: 16, alignItems: 'center', marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  revKo: { fontSize: 28, fontWeight: '800', color: '#0f172a' },
  revEn: { fontSize: 18, marginTop: 8, color: '#0f172a' },
  tap: { color: '#64748b', marginTop: 8 },
  rateRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  rateBtn: { flex: 1, backgroundColor: '#0ea5e9', padding: 12, borderRadius: 12, alignItems: 'center' },
  rateText: { color: 'white', fontWeight: '700' },

  quizHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  prompt: { fontSize: 22, fontWeight: '700', marginBottom: 12, color: '#0f172a' },
  opt: { padding: 12, backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 8 },
  optSelected: { backgroundColor: '#dbeafe', borderColor: '#93c5fd' },
  optText: { color: '#0f172a' },

  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  toggle: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: '#94a3b8' },
  toggleActive: { backgroundColor: '#0ea5e9', borderColor: '#0ea5e9' },
  toggleText: { color: '#334155', fontWeight: '700' },
  toggleTextActive: { color: 'white' },

  input: { width: 80, backgroundColor: 'white', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 8, textAlign: 'center' },
});
