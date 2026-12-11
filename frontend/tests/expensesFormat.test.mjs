import assert from 'node:assert/strict';
import Module from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const distDir = path.resolve(frontendDir, '.test-dist/cjs');
const req = Module.createRequire(import.meta.url);

const {
  clampDate,
  equalShare,
  formatDateHeading,
  groupExpensesByDate,
  modeIcon,
  modeLabel,
  shiftMonth,
  todayIso,
} = req(path.join(distDir, 'screens/expenses/expenseFormat.js'));

test('shiftMonth rolls across year boundaries cleanly', () => {
  assert.deepEqual(shiftMonth(1, 2026, -1), { month: 12, year: 2025 });
  assert.deepEqual(shiftMonth(12, 2026, 1), { month: 1, year: 2027 });
});

test('equalShare distributes paise remainder across early shares without losing a paisa', () => {
  const shares = [0, 1, 2].map((index) => equalShare(100, index, 3));
  assert.deepEqual(shares, [33.34, 33.33, 33.33]);
  assert.equal(equalShare(100, 0, 0), 0);
});

test('groupExpensesByDate groups items in order and handles undated expenses', () => {
  const today = todayIso();
  const sample = (id, expenseDate) => ({
    id,
    name: `Item ${id}`,
    amount: 100,
    userShare: 100,
    currency: 'INR',
    paymentMode: 'CASH',
    categoryId: 'food',
    categoryName: 'Food',
    iconId: 'food',
    expenseDate,
    isSplit: false,
    creatorUserId: 'u1',
    creatorName: 'You',
    canEdit: true,
    canDelete: true,
    version: 1,
    participants: [],
  });

  const groups = groupExpensesByDate([
    sample('1', today),
    sample('2', today),
    sample('3', '2026-12-01'),
    sample('4', ''),
  ]);

  assert.equal(groups.length, 3);
  assert.equal(groups[0].label, 'Today');
  assert.deepEqual(groups[0].items.map((item) => item.id), ['1', '2']);
  assert.equal(groups[1].date, '2026-12-01');
  assert.equal(groups[1].label, formatDateHeading('2026-12-01'));
  assert.equal(groups[2].label, 'Earlier');
});

test('clampDate caps future dates at today and mode helpers map all payment modes', () => {
  const today = todayIso();
  assert.equal(clampDate('2099-12-31'), today);
  assert.equal(modeLabel('DEBIT_CARD'), 'Debit card');
  assert.equal(modeIcon('CREDIT_CARD'), 'card');
});

test('ExpenseEditorSheet keeps sheetContainer flex-grown when keyboard is open and matches BottomSheet keyboard state', async () => {
  const React = req('react');
  const ReactDOMServer = req('react-dom/server');
  const prevLoader = Module._load;
  let keyboardState = { height: 0, isVisible: false };

  const capture = [];
  const createComponent = (name, tag = 'div') => (props) => {
    capture.push({ name, style: props.style, props });
    return React.createElement(tag, { 'data-rn': name, 'data-style': JSON.stringify(props.style ?? null) }, props.children);
  };
  let mockOs = 'ios';

  try {
    Module._load = function patchedLoad(request, parent, isMain) {
      if (request === '@expo/vector-icons/Ionicons') {
        return { __esModule: true, default: () => null };
      }
      if (request === '@react-native-community/datetimepicker') {
        return { __esModule: true, default: createComponent('DateTimePicker'), DateTimePickerAndroid: { open: () => {} } };
      }
      if (request === '@react-native-picker/picker') {
        return { Picker: Object.assign(createComponent('Picker'), { Item: () => null }) };
      }
      if (request === 'expo-linear-gradient') {
        return { LinearGradient: ({ children }) => React.createElement('div', null, children) };
      }
      if (request === 'expo-secure-store') {
        return {
          getItemAsync: async () => null,
          setItemAsync: async () => {},
          deleteItemAsync: async () => {},
        };
      }
      if (request === '@react-native-async-storage/async-storage') {
        return {
          __esModule: true,
          default: {
            getItem: async () => null,
            setItem: async () => {},
            removeItem: async () => {},
            multiRemove: async () => {},
          },
        };
      }
      if (request === 'react-native-keyboard-controller') {
        return {
          KEYBOARD_BORDER_RADIUS: 0,
          KeyboardStickyView: ({ children }) => React.createElement('div', null, children),
          useKeyboardState: (selector) => selector(keyboardState),
        };
      }
      if (request === 'react-native-safe-area-context') {
        return { useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) };
      }
      if (request === 'react-native-reanimated') {
        const animBase = { duration: () => animBase, easing: () => animBase, reduceMotion: () => animBase };
        const Comp = (p) => React.createElement('div', null, p.children);
        return {
          __esModule: true,
          default: {
            View: Comp,
            Text: Comp,
            ScrollView: createComponent('AnimatedScrollView'),
          },
          Easing: { out: (f) => f, cubic: (x) => x },
          Extrapolation: { CLAMP: 'clamp' },
          FadeIn: animBase,
          FadeInDown: animBase,
          FadeOut: animBase,
          LinearTransition: animBase,
          ReduceMotion: { System: 'system' },
          SlideInDown: animBase,
          interpolate: () => 0,
          useAnimatedScrollHandler: () => () => {},
          useAnimatedStyle: () => ({}),
          useSharedValue: (v) => ({ value: v }),
          withTiming: (v) => v,
        };
      }
      if (request === 'react-native') {
        return {
          Platform: { get OS() { return mockOs; }, select: (o) => o[mockOs] ?? o.default },
          ActionSheetIOS: { showActionSheetWithOptions: () => {} },
          Keyboard: { dismiss: () => {} },
          StyleSheet: {
            create: (s) => s,
            flatten: (s) => (Array.isArray(s) ? Object.assign({}, ...s.filter(Boolean)) : (s || {})),
            hairlineWidth: 1,
            absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
          },
          useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
          AccessibilityInfo: {
            isReduceMotionEnabled: async () => false,
            addEventListener: () => ({ remove: () => {} }),
            setAccessibilityFocus: () => {},
          },
          BackHandler: { addEventListener: () => ({ remove: () => {} }) },
          PanResponder: { create: () => ({ panHandlers: {} }) },
          findNodeHandle: () => null,
          Easing: { out: (f) => f, in: (f) => f, cubic: (x) => x, ease: (x) => x },
          Animated: {
            Value: class { constructor(v) { this.v = v; } setValue(v) { this.v = v; } interpolate() { return 0; } },
            View: createComponent('RNAnimatedView'),
            timing: () => ({ start: () => {} }),
            parallel: () => ({ start: () => {} }),
            sequence: () => ({ start: () => {} }),
            loop: () => ({ start: () => {}, stop: () => {} }),
            spring: () => ({ start: () => {} }),
          },
          Modal: ({ visible, children }) => (visible ? React.createElement('div', null, children) : null),
          View: createComponent('View'),
          ScrollView: createComponent('ScrollView'),
          Text: createComponent('Text', 'span'),
          TextInput: createComponent('TextInput', 'input'),
          Pressable: ({ children }) => React.createElement('button', null, typeof children === 'function' ? children({ pressed: false }) : children),
          Vibration: { vibrate: () => {} },
        };
      }
      return prevLoader.call(this, request, parent, isMain);
    };

    delete req.cache[path.join(distDir, 'screens/expenses/ExpenseEditorSheet.js')];
    const { ExpenseEditorSheet } = req(path.join(distDir, 'screens/expenses/ExpenseEditorSheet.js'));

    const renderSheet = (nextState) => {
      capture.length = 0;
      keyboardState = nextState;
      return ReactDOMServer.renderToStaticMarkup(
        React.createElement(ExpenseEditorSheet, {
          visible: true,
          expense: null,
          month: 12,
          year: 2026,
          resume: null,
          onClose: () => {},
          onLeaveForBudgets: () => {},
          onOpenBudgets: () => {},
          onSaved: async () => {},
        }),
      );
    };

    // 1) Open keyboard (height > 0): ScrollView gets flex: 1, so its parent sheetContainer must also have flex: 1
    const openMarkup = renderSheet({ height: 308, isVisible: true });
    assert.match(openMarkup, /Add expense/);
    const openScrollIdx = capture.findIndex((item) => item.name === 'ScrollView');
    assert.ok(openScrollIdx > 0);
    const openScrollStyle = capture[openScrollIdx].style;
    const openContainerStyle = Object.assign({}, ...(Array.isArray(capture[openScrollIdx - 1].style) ? capture[openScrollIdx - 1].style : [capture[openScrollIdx - 1].style]).filter(Boolean));
    assert.equal(openScrollStyle.flex, 1);
    assert.equal(openContainerStyle.flex, 1);

    // 2) Hardware keyboard / zero-height keyboard (height === 0, isVisible === true): must NOT set flex: 1
    renderSheet({ height: 0, isVisible: true });
    const hwScrollIdx = capture.findIndex((item) => item.name === 'ScrollView');
    assert.ok(hwScrollIdx > 0);
    const hwScrollStyle = capture[hwScrollIdx].style;
    const hwContainerStyle = Object.assign({}, ...(Array.isArray(capture[hwScrollIdx - 1].style) ? capture[hwScrollIdx - 1].style : [capture[hwScrollIdx - 1].style]).filter(Boolean));
    assert.equal(hwScrollStyle.flex, undefined);
    assert.equal(hwContainerStyle.flex, undefined);

    // 3) Note field uses ascii-capable keyboard on iOS to prevent multilingual keypad switching
    const noteInputs = capture.filter((item) => item.name === 'TextInput' && item.props?.placeholder === 'Coffee, groceries...');
    assert.equal(noteInputs.length, 1);
    assert.equal(noteInputs[0].props.keyboardType, 'ascii-capable');

    // 4) Android renders dropdown Picker sized to row and default keyboardType on Note
    mockOs = 'android';
    renderSheet({ height: 0, isVisible: false });
    const androidPickers = capture.filter((item) => item.name === 'Picker');
    assert.equal(androidPickers.length, 1);
    assert.equal(androidPickers[0].props.mode, 'dropdown');
    assert.deepEqual(androidPickers[0].style, { width: '100%', height: '100%' });
    const androidNoteInputs = capture.filter((item) => item.name === 'TextInput' && item.props?.placeholder === 'Coffee, groceries...');
    assert.equal(androidNoteInputs.length, 1);
    assert.equal(androidNoteInputs[0].props.keyboardType, 'default');
  } finally {
    Module._load = prevLoader;
  }
});
