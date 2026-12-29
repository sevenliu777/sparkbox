import React, { memo, useMemo } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';

import { useApp } from '@/context/AppContext';
import { splitContentWithTags } from '@/utils/tags';

interface HighlightedTextProps {
  content: string;
  searchQuery?: string;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
  onTagPress?: (tag: string) => void;
}

function renderWithQueryHighlight(
  text: string,
  query: string,
  highlightBg: string,
  baseKey: string
): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    if (part.toLowerCase() === trimmed.toLowerCase()) {
      return (
        <Text
          key={`${baseKey}-q-${idx}`}
          style={{
            backgroundColor: highlightBg,
            borderRadius: 3,
          }}>
          {part}
        </Text>
      );
    }
    return <React.Fragment key={`${baseKey}-t-${idx}`}>{part}</React.Fragment>;
  });
}

export const HighlightedText = memo(function HighlightedText({
  content,
  searchQuery = '',
  numberOfLines,
  style,
  onTagPress,
}: HighlightedTextProps) {
  const { palette } = useApp();
  const segments = useMemo(() => splitContentWithTags(content), [content]);

  return (
    <Text style={[{ color: palette.text, fontSize: 15.5, lineHeight: 23.5 }, style]} numberOfLines={numberOfLines}>
      {segments.map((seg, index) => {
        if (seg.type === 'tag' && seg.tagName) {
          return (
            <Text
              key={`seg-${index}`}
              onPress={onTagPress ? () => onTagPress(seg.tagName!) : undefined}
              style={{
                color: palette.tagText,
                fontWeight: '600',
              }}>
              {renderWithQueryHighlight(seg.value, searchQuery, palette.highlightBg, `tag-${index}`)}
            </Text>
          );
        }

        return (
          <React.Fragment key={`seg-${index}`}>
            {renderWithQueryHighlight(seg.value, searchQuery, palette.highlightBg, `txt-${index}`)}
          </React.Fragment>
        );
      })}
    </Text>
  );
});
