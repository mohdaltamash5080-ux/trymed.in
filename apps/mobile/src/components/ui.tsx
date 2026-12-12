import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { c, radius } from '../theme';

export function Screen({ children, scroll = true, pad = true }: { children: ReactNode; scroll?: boolean; pad?: boolean }) {
  const body = scroll ? <ScrollView contentContainerStyle={[pad && s.pad, { gap: 12 }]} keyboardShouldPersistTaps="handled">{children}</ScrollView> : <View style={[{ flex: 1, gap: 12 }, pad && s.pad]}>{children}</View>;
  return <SafeAreaView style={{ flex: 1, backgroundColor: c.cream }} edges={['left', 'right']}>{body}</SafeAreaView>;
}
export const H1 = ({ children }: { children: ReactNode }) => <Text accessibilityRole="header" style={s.h1}>{children}</Text>;
export const H2 = ({ children }: { children: ReactNode }) => <Text accessibilityRole="header" style={s.h2}>{children}</Text>;
export const Body = ({ children, muted, bold, style }: { children: ReactNode; muted?: boolean; bold?: boolean; style?: object }) => <Text style={[s.body, muted && { color: c.muted }, bold && { fontWeight: '700' }, style]}>{children}</Text>;
export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => <View style={[s.card, style]}>{children}</View>;
export const Row = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]}>{children}</View>;

export function Button({ title, onPress, variant = 'primary', disabled, busy, style }: { title: string; onPress: () => void; variant?: 'primary' | 'outline' | 'danger'; disabled?: boolean; busy?: boolean; style?: ViewStyle }) {
  const off = disabled || busy;
  const bg = variant === 'primary' ? c.green : c.white; const fg = variant === 'primary' ? c.white : variant === 'danger' ? c.red : c.green; const border = variant === 'danger' ? c.red : c.green;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} accessibilityLabel={title} onPress={off ? undefined : onPress}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, borderColor: border, opacity: off ? 0.5 : pressed ? 0.85 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}
export function Field({ label, error, ...p }: TextInputProps & { label: string; error?: string }) {
  return <View style={{ gap: 4 }}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={c.muted} {...p} style={[s.input, p.multiline && { height: 96, textAlignVertical: 'top', paddingTop: 10 }]} />{error ? <Text style={s.err}>{error}</Text> : null}</View>;
}
export const ErrorText = ({ children }: { children?: string | null }) => (children ? <Text accessibilityRole="alert" style={s.err}>{children}</Text> : null);
export const Notice = ({ children, tone = 'mint' }: { children: ReactNode; tone?: 'mint' | 'orange' }) => <View style={[s.notice, tone === 'orange' && { backgroundColor: '#FDF1E3' }]}><Text style={{ color: tone === 'orange' ? '#8A4B0F' : c.dark, fontSize: 13 }}>{children}</Text></View>;
export const Empty = ({ children }: { children: ReactNode }) => <Card><Body muted>{children}</Body></Card>;
export const Loading = () => <View style={{ padding: 24 }}><ActivityIndicator color={c.green} accessibilityLabel="Loading" /></View>;
export function Tag({ children }: { children: ReactNode }) { return <View style={s.tag}><Text style={{ fontSize: 11, color: c.dark, fontWeight: '600' }}>{children}</Text></View>; }

const s = StyleSheet.create({
  pad: { padding: 16 }, h1: { fontSize: 22, fontWeight: '800', color: c.charcoal }, h2: { fontSize: 16, fontWeight: '700', color: c.charcoal }, body: { fontSize: 14, color: c.charcoal, lineHeight: 20 },
  card: { backgroundColor: c.white, borderRadius: radius, borderWidth: 1, borderColor: c.line, padding: 12, gap: 6 },
  btn: { minHeight: 46, borderRadius: radius, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }, btnText: { fontSize: 15, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '600', color: c.charcoal }, input: { minHeight: 46, borderWidth: 1, borderColor: c.line, borderRadius: radius, paddingHorizontal: 12, fontSize: 15, backgroundColor: c.white, color: c.charcoal },
  err: { color: c.red, fontSize: 13 }, notice: { backgroundColor: c.mint, borderRadius: radius, padding: 10 }, tag: { backgroundColor: c.mint, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' },
});
