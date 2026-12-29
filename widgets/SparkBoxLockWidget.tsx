import {
  AccessoryWidgetBackground,
  HStack,
  Image,
  Text,
  VStack,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type SparkBoxLockWidgetProps = {
  lang?: 'zh' | 'en';
  pendingReminders: number;
  nextReminderHint: string;
};

const INITIAL_LOCK_PROPS: SparkBoxLockWidgetProps = {
  lang: 'en',
  pendingReminders: 0,
  nextReminderHint: 'Tap to capture a quick idea',
};

const SparkBoxLockWidget = createWidget<SparkBoxLockWidgetProps>(
  'SparkBoxLockWidget',
  (props: SparkBoxLockWidgetProps, environment: WidgetEnvironment) => {
    'widget';

    const pending = props.pendingReminders ?? 0;
    const isEn = props.lang === 'en';

    if (environment.widgetFamily === 'accessoryInline') {
      return (
        <HStack
          spacing={4}
          modifiers={[
            containerBackground({ type: 'color', color: 'clear' }, 'widget'),
            widgetURL('sparkbox://quick-capture'),
          ]}>
          <Image systemName="sparkles" size={12} />
          <Text modifiers={[lineLimit(1)]}>
            {pending > 0
              ? isEn
                ? `SparkBox · ${pending} due`
                : `闪念箱 · ${pending} 项待提醒`
              : isEn
                ? 'SparkBox · Capture'
                : '闪念箱 · 速记灵感'}
          </Text>
        </HStack>
      );
    }

    if (environment.widgetFamily === 'accessoryRectangular') {
      return (
        <VStack
          alignment="leading"
          spacing={3}
          modifiers={[
            frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'leading' }),
            containerBackground({ type: 'color', color: 'clear' }, 'widget'),
            widgetURL('sparkbox://quick-capture'),
          ]}>
          <HStack alignment="center" spacing={5}>
            <Image systemName="square.and.pencil" size={13} />
            <Text modifiers={[font({ size: 13, weight: 'bold' }), lineLimit(1)]}>
              {isEn ? 'SparkBox · Quick Capture' : '闪念箱 · 一键速记'}
            </Text>
          </HStack>
          <Text
            modifiers={[
              font({ size: 12 }),
              foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
              lineLimit(2),
            ]}>
            {props.nextReminderHint || (isEn ? 'Tap to jot down an idea' : '轻点立即记录此刻灵感')}
          </Text>
        </VStack>
      );
    }

    return (
      <ZStack
        modifiers={[
          containerBackground({ type: 'color', color: 'clear' }, 'widget'),
          widgetURL('sparkbox://quick-capture'),
        ]}>
        <AccessoryWidgetBackground />
        <VStack alignment="center" spacing={2}>
          <Image systemName="square.and.pencil" size={19} />
          <Text modifiers={[font({ size: 10, weight: 'semibold' }), lineLimit(1)]}>
            {pending > 0 ? (isEn ? `${pending} Due` : `${pending}提醒`) : isEn ? 'Note' : '速记'}
          </Text>
        </VStack>
      </ZStack>
    );
  },
  INITIAL_LOCK_PROPS
);

export default SparkBoxLockWidget;
