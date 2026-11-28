import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  ScrollView,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Eye, EyeOff, Fingerprint, ArrowRight } from 'lucide-react-native';
import { COLORS, COMMON_STYLES } from '../../theme/theme';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../../components/BrandLogo';

export const LoginScreen = () => {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<'email' | 'password' | null>(null);

  const handleLogin = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      Alert.alert('Lỗi', 'Vui lòng nhập email và mật khẩu.');
      return;
    }

    setIsLoading(true);
    try {
      await login(trimmedEmail, password);
      // Navigation is handled automatically by RootNavigator
      // when isAuthenticated becomes true
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('401')) {
        Alert.alert('Đăng nhập thất bại', 'Email hoặc mật khẩu không đúng.\n\nGợi ý: Mật khẩu mặc định là 123456');
      } else if (msg.includes('abort')) {
        Alert.alert('Lỗi kết nối', 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng.');
      } else {
        Alert.alert('Lỗi', `Đăng nhập thất bại: ${msg}`);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={[COMMON_STYLES.container, styles.screenRoot]}>
      <StatusBar barStyle="light-content" {...({ backgroundColor: '#0F172A' } as any)} />

      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {/* Compact Deep Slate Brand Header */}
          <SafeAreaView style={styles.brandHeader} edges={['top']}>
            <BrandLogo size="small" variant="dark" showSlogan showPills={false} />
          </SafeAreaView>

          {/* Overlapping Form Sheet Card (Zero Awkward Gap) */}
          <View style={styles.sheetWrapper}>
            <View style={styles.formCard}>
              <View style={styles.formHeaderBlock}>
                <Text style={styles.formTitle}>Đăng nhập tài xế</Text>
                <Text style={styles.formSubtitle}>
                  Sử dụng tài khoản nội bộ được cấp bởi bộ phận Điều phối
                </Text>
              </View>

              <View style={styles.formContainer}>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Email công việc</Text>
                  <TextInput
                    style={[
                      styles.input,
                      focusedField === 'email' && styles.inputFocused,
                    ]}
                    placeholder="Nhập email tài khoản"
                    placeholderTextColor="#94A3B8"
                    value={email}
                    onChangeText={setEmail}
                    onFocus={() => setFocusedField('email')}
                    onBlur={() => setFocusedField((prev) => (prev === 'email' ? null : prev))}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    editable={!isLoading}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Mật khẩu</Text>
                  <View
                    style={[
                      styles.passwordContainer,
                      focusedField === 'password' && styles.inputFocused,
                    ]}
                  >
                    <TextInput
                      style={styles.passwordInput}
                      placeholder="Nhập mật khẩu"
                      placeholderTextColor="#94A3B8"
                      value={password}
                      onChangeText={setPassword}
                      onFocus={() => setFocusedField('password')}
                      onBlur={() => setFocusedField((prev) => (prev === 'password' ? null : prev))}
                      secureTextEntry={!showPassword}
                      editable={!isLoading}
                    />
                    <TouchableOpacity
                      onPress={() => setShowPassword(!showPassword)}
                      style={styles.eyeIcon}
                      activeOpacity={0.7}
                    >
                      {showPassword ? (
                        <EyeOff color={COLORS.textSecondary} size={20} />
                      ) : (
                        <Eye color={COLORS.textSecondary} size={20} />
                      )}
                    </TouchableOpacity>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.forgotPassword}
                  activeOpacity={0.7}
                  onPress={() =>
                    Alert.alert(
                      'Hỗ trợ',
                      'Vui lòng liên hệ Quản lý đội xe / Điều phối viên để đặt lại mật khẩu.',
                    )
                  }
                >
                  <Text style={styles.forgotPasswordText}>Quên mật khẩu?</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.primaryButton, isLoading && styles.buttonDisabled]}
                  onPress={handleLogin}
                  disabled={isLoading}
                  activeOpacity={0.85}
                >
                  {isLoading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Text style={styles.primaryButtonText}>ĐĂNG NHẬP</Text>
                      <ArrowRight color="#FFFFFF" size={18} style={styles.ctaArrowIcon} />
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.biometricButton}
                  disabled={isLoading}
                  activeOpacity={0.75}
                  onPress={() =>
                    Alert.alert(
                      'Sinh trắc học',
                      'Tính năng FaceID/Vân tay sẵn sàng sau khi đăng nhập thành công lần đầu.',
                    )
                  }
                >
                  <Fingerprint color="#D92D20" size={18} style={styles.biometricIcon} />
                  <Text style={styles.biometricButtonText}>DÙNG SINH TRẮC HỌC</Text>
                </TouchableOpacity>
              </View>
            </View>

            <SafeAreaView edges={['bottom']} style={styles.footerSafeArea}>
              <Text style={styles.footerNote}>SmartExpress Driver • Hệ thống điều phối nội bộ</Text>
            </SafeAreaView>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    backgroundColor: '#F8FAFC',
  },
  keyboardContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: '#F8FAFC',
  },
  brandHeader: {
    backgroundColor: '#0F172A',
    paddingTop: 20,
    paddingBottom: 44,
    paddingHorizontal: 24,
    borderBottomWidth: 2,
    borderBottomColor: '#D92D20',
    alignItems: 'center',
  },
  sheetWrapper: {
    flex: 1,
    paddingHorizontal: 16,
    marginTop: -24,
    justifyContent: 'space-between',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  formHeaderBlock: {
    marginBottom: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  formTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  formSubtitle: {
    fontSize: 13,
    color: '#475569',
    marginTop: 4,
    lineHeight: 18,
  },
  formContainer: {
    width: '100%',
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    height: 48,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#0F172A',
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    height: 48,
  },
  inputFocused: {
    borderColor: '#0F172A',
  },
  passwordInput: {
    flex: 1,
    height: '100%',
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#0F172A',
  },
  eyeIcon: {
    height: '100%',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  forgotPassword: {
    alignSelf: 'flex-end',
    marginBottom: 18,
  },
  forgotPasswordText: {
    color: '#D92D20',
    fontSize: 13,
    fontWeight: '600',
  },
  primaryButton: {
    backgroundColor: '#0F172A',
    minHeight: 50,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  ctaArrowIcon: {
    marginLeft: 8,
  },
  biometricButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    marginTop: 12,
    backgroundColor: '#FFFFFF',
  },
  biometricIcon: {
    marginRight: 8,
  },
  biometricButtonText: {
    color: '#0F172A',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  footerSafeArea: {
    paddingVertical: 18,
    alignItems: 'center',
  },
  footerNote: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '500',
  },
});
