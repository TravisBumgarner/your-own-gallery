import { MaterialIcons } from '@expo/vector-icons';
import { StyleSheet, TextInput, View } from 'react-native';

import { useTheme } from '../../styles/useTheme';
import { IconButton } from '../ui';

interface SheetTextFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  /** Doubles as the screen-reader label. */
  placeholder: string;
  onSubmit?: () => void;
  /** Shows a magnifying glass inside the box. */
  searchIcon?: boolean;
  /** Put the cursor in the box as soon as it appears. */
  autoFocus?: boolean;
  /** Show the number keyboard. */
  numeric?: boolean;
}

/**
 * The filter screens' text box. Focused automatically only where typing is
 * the whole point of the screen (search). Its text stays at 16px
 * while the rest of the phone UI is smaller: below that, iOS zooms the page
 * when the box is focused.
 */
export default function SheetTextField({
  value,
  onChangeText,
  placeholder,
  onSubmit,
  searchIcon = false,
  autoFocus = false,
  numeric = false,
}: SheetTextFieldProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.box,
        {
          backgroundColor: colors.background,
          borderColor: colors.textSecondary,
        },
      ]}
    >
      {searchIcon ? (
        <MaterialIcons name="search" size={16} color={colors.textPrimary} />
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel={placeholder}
        autoFocus={autoFocus}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="search"
        style={[styles.input, { color: colors.textPrimary }]}
      />
      {value ? (
        <IconButton
          icon="close"
          label="Clear text"
          onPress={() => onChangeText('')}
          size={34}
          iconSize={14}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingLeft: 10,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 34,
    padding: 0,
    fontSize: 16,
    // The box draws the focus state; the browser's own ring would double it.
    outlineStyle: 'none',
  } as object,
});
