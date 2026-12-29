import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  background,
  containerBackground,
  cornerRadius,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  padding,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type SparkBoxHomeWidgetProps = {
  lang?: 'zh' | 'en';
  totalNotes: number;
  todayReminders: number;
  overdueReminders: number;
  nextReminderText: string;
  nextReminderTime: string;
  latestNoteText: string;
  latestNoteTime: string;
};

const INITIAL_HOME_PROPS: SparkBoxHomeWidgetProps = {
  lang: 'en',
  totalNotes: 0,
  todayReminders: 0,
  overdueReminders: 0,
  nextReminderText: 'Tap to capture a new spark or reminder',
  nextReminderTime: '',
  latestNoteText: 'Open SparkBox to jot down fleeting ideas onto warm book pages.',
  latestNoteTime: '',
};

const SparkBoxHomeWidget = createWidget<SparkBoxHomeWidgetProps>(
  'SparkBoxHomeWidget',
  (props: SparkBoxHomeWidgetProps, environment: WidgetEnvironment) => {
    'widget';

    const isDark = environment.colorScheme === 'dark';
    const isEn = props.lang === 'en';
    const pageBg = isDark ? '#191611' : '#F6EEDB';
    const cardBg = isDark ? '#231F18' : '#FCF8EE';
    const inkPrimary = isDark ? '#F2E9D8' : '#2B2318';
    const inkSecondary = isDark ? '#BCB09A' : '#685B48';
    const inkMuted = isDark ? '#867A67' : '#998A73';
    const accent = isDark ? '#E0814E' : '#B55828';
    const danger = isDark ? '#EA6F66' : '#B9382C';
    const pillBg = isDark ? '#3E291D' : '#F5E1D1';

    const pendingTotal = (props.overdueReminders ?? 0) + (props.todayReminders ?? 0);
    const hasOverdue = (props.overdueReminders ?? 0) > 0;
    const hasReminder = Boolean(props.nextReminderTime);

    if (environment.widgetFamily === 'systemMedium') {
      return (
        <VStack
          alignment="leading"
          spacing={10}
          modifiers={[
            padding({ all: 14 }),
            frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }),
            containerBackground(pageBg, 'widget'),
            widgetURL('sparkbox://quick-capture'),
          ]}>
          {/* Top Header */}
          <HStack alignment="center" spacing={6}>
            <Image systemName="sparkles" size={14} color={accent} />
            <Text
              modifiers={[
                font({ size: 15, weight: 'bold', design: 'serif' }),
                foregroundStyle(inkPrimary),
              ]}>
              {isEn ? 'SparkBox' : '闪念箱'}
            </Text>
            <Text modifiers={[font({ size: 11, weight: 'medium' }), foregroundStyle(inkMuted)]}>
              {isEn ? `${props.totalNotes ?? 0} notes` : `${props.totalNotes ?? 0} 条灵感`}
            </Text>
            <Spacer />
            <Link destination="sparkbox://quick-capture">
              <HStack
                alignment="center"
                spacing={4}
                modifiers={[
                  padding({ horizontal: 10, vertical: 5 }),
                  background(accent),
                  cornerRadius(999),
                ]}>
                <Image systemName="plus" size={11} color="#FFFDF8" />
                <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle('#FFFDF8')]}>
                  {isEn ? 'Capture' : '速记'}
                </Text>
              </HStack>
            </Link>
          </HStack>

          {/* Two-column Warm Ivory Cards */}
          <HStack alignment="top" spacing={10}>
            {/* Left: Upcoming Reminder */}
            <Link destination="sparkbox://reminders">
              <VStack
                alignment="leading"
                spacing={5}
                modifiers={[
                  padding({ all: 10 }),
                  frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }),
                  background(cardBg),
                  cornerRadius(12),
                ]}>
                <HStack alignment="center" spacing={4}>
                  <Image
                    systemName={hasOverdue ? 'alarm.fill' : 'bell.fill'}
                    size={11}
                    color={hasOverdue ? danger : accent}
                  />
                  <Text
                    modifiers={[
                      font({ size: 11, weight: 'semibold' }),
                      foregroundStyle(hasOverdue ? danger : accent),
                    ]}>
                    {pendingTotal > 0
                      ? isEn
                        ? `Due · ${pendingTotal}`
                        : `待提醒 · ${pendingTotal}`
                      : isEn
                        ? 'Reminders'
                        : '提醒事项'}
                  </Text>
                </HStack>
                <Text
                  modifiers={[
                    font({ size: 12.5, weight: 'medium' }),
                    foregroundStyle(inkPrimary),
                    lineLimit(2),
                  ]}>
                  {props.nextReminderText || (isEn ? 'No pending reminders today' : '今天暂无待办提醒')}
                </Text>
                <Spacer />
                <Text
                  modifiers={[
                    font({ size: 10.5, weight: 'medium' }),
                    foregroundStyle(hasOverdue ? danger : inkMuted),
                    lineLimit(1),
                  ]}>
                  {props.nextReminderTime || (isEn ? 'Tap to view all' : '轻点查看全部')}
                </Text>
              </VStack>
            </Link>

            {/* Right: Latest Spark */}
            <Link destination="sparkbox://quick-capture">
              <VStack
                alignment="leading"
                spacing={5}
                modifiers={[
                  padding({ all: 10 }),
                  frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }),
                  background(cardBg),
                  cornerRadius(12),
                ]}>
                <HStack alignment="center" spacing={4}>
                  <Image systemName="book.pages" size={11} color={inkSecondary} />
                  <Text
                    modifiers={[
                      font({ size: 11, weight: 'semibold' }),
                      foregroundStyle(inkSecondary),
                    ]}>
                    {isEn ? 'Latest Spark' : '最新灵感'}
                  </Text>
                </HStack>
                <Text
                  modifiers={[
                    font({ size: 12.5, weight: 'regular' }),
                    foregroundStyle(inkPrimary),
                    lineLimit(3),
                  ]}>
                  {props.latestNoteText || (isEn ? 'Tap to capture your first spark' : '轻点记下脑海中的第一条灵感')}
                </Text>
                <Spacer />
                <Text
                  modifiers={[
                    font({ size: 10.5 }),
                    foregroundStyle(inkMuted),
                    lineLimit(1),
                  ]}>
                  {props.latestNoteTime || (isEn ? 'Ready anytime' : '随时落纸')}
                </Text>
              </VStack>
            </Link>
          </HStack>
        </VStack>
      );
    }

    return (
      <VStack
        alignment="leading"
        spacing={8}
        modifiers={[
          padding({ all: 14 }),
          frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }),
          containerBackground(pageBg, 'widget'),
          widgetURL('sparkbox://quick-capture'),
        ]}>
        <HStack alignment="center" spacing={5}>
          <Image systemName="sparkles" size={13} color={accent} />
          <Text
            modifiers={[
              font({ size: 14, weight: 'bold', design: 'serif' }),
              foregroundStyle(inkPrimary),
            ]}>
            {isEn ? 'SparkBox' : '闪念箱'}
          </Text>
          <Spacer />
          {pendingTotal > 0 ? (
            <Text
              modifiers={[
                font({ size: 10.5, weight: 'bold' }),
                foregroundStyle(hasOverdue ? danger : accent),
                padding({ horizontal: 6, vertical: 2 }),
                background(pillBg),
                cornerRadius(999),
              ]}>
              {`${pendingTotal}`}
            </Text>
          ) : null}
        </HStack>

        <VStack
          alignment="leading"
          spacing={4}
          modifiers={[
            padding({ all: 9 }),
            frame({ maxWidth: Infinity, alignment: 'topLeading' }),
            background(cardBg),
            cornerRadius(11),
          ]}>
          {hasReminder ? (
            <Text
              modifiers={[
                font({ size: 10.5, weight: 'semibold' }),
                foregroundStyle(hasOverdue ? danger : accent),
                lineLimit(1),
              ]}>
              {props.nextReminderTime}
            </Text>
          ) : null}
          <Text
            modifiers={[
              font({ size: 12, weight: 'medium' }),
              foregroundStyle(inkPrimary),
              lineLimit(hasReminder ? 2 : 3),
            ]}>
            {hasReminder ? props.nextReminderText : props.latestNoteText}
          </Text>
        </VStack>

        <Spacer />

        <HStack
          alignment="center"
          spacing={5}
          modifiers={[
            padding({ horizontal: 10, vertical: 6 }),
            frame({ maxWidth: Infinity, alignment: 'center' }),
            background(accent),
            cornerRadius(999),
          ]}>
          <Image systemName="square.and.pencil" size={11} color="#FFFDF8" />
          <Text modifiers={[font({ size: 11.5, weight: 'semibold' }), foregroundStyle('#FFFDF8')]}>
            {isEn ? 'Quick Capture' : '一键速记'}
          </Text>
        </HStack>
      </VStack>
    );
  },
  INITIAL_HOME_PROPS
);

export default SparkBoxHomeWidget;
