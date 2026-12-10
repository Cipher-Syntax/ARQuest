import React, { useState } from "react";
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    ImageBackground,
    Image,
} from "react-native";
import { useRouter, Link } from "expo-router";
import { useBrandTheme } from "../../hooks/useBrandTheme";
import { useThemeColors } from "../../context/ThemeContext";
import { useThemedStyles } from "../../hooks/useThemedStyles";
import { useBottomInset } from "../../components/ui/SafeAreaSheet";
import { Calendar, Eye, EyeOff, Check, X } from "lucide-react-native";
import { useAuth } from "../../hooks/useAuth";
import ARButton from "../../components/ar/ARButton";
import DatePickerModal from "../../components/ui/DatePickerModal";
import { formatDateDisplay, getAdultCutoffDate } from "../../utils/date";
import { fonts } from "../../constants/typography";

export default function RegisterScreen() {
    const colors = useThemeColors();
    const styles = useThemedStyles(createStyles);
    const router = useRouter();
    const bottomInset = useBottomInset(40);
    const { register, isLoading } = useAuth();
    const { logoSource, appName, primaryColor } = useBrandTheme();

    const [formData, setFormData] = useState({
        username: "",
        email: "",
        password: "",
        password_confirm: "",
        first_name: "",
        middle_initial: "",
        last_name: "",
        birthdate: "",
    });

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [error, setError] = useState("");
    const [fieldErrors, setFieldErrors] = useState({});
    const [showBirthdatePicker, setShowBirthdatePicker] = useState(false);

    const isLengthValid = formData.password.length >= 8;
    const isUpperValid = /[A-Z]/.test(formData.password);
    const isLowerValid = /[a-z]/.test(formData.password);
    const isNumberValid = /\d/.test(formData.password);
    const isSpecialValid = /[\W_]/.test(formData.password);

    const handleChange = (name, value) => {
        setFormData((prev) => ({ ...prev, [name]: value }));
        if (fieldErrors[name]) {
            setFieldErrors((prev) => ({ ...prev, [name]: null }));
        }
    };

    const handleRegister = async () => {
        try {
            setError("");
            setFieldErrors({});

            const responseData = await register(formData);
            // Backend returns the email in success data — pass it to the OTP screen
            const returnedEmail = responseData?.data?.email || formData.email;

            router.replace({
                pathname: "/(auth)/verify-otp",
                params: { 
                    username: formData.username,
                    email: returnedEmail,
                    from: "register",
                }
            });
        } catch (err) {
            console.log("Registration error:", err);

            const responseBody = err?.data || err?.response?.data || {};
            const apiError = responseBody?.error;
            const validationDetails =
                apiError?.details || responseBody?.details || responseBody?.data || responseBody;
            const newFieldErrors = {};
            let generalValidationMessage = "";

            if (validationDetails && typeof validationDetails === "object") {
                Object.entries(validationDetails).forEach(([key, value]) => {
                    const message = Array.isArray(value) ? value[0] : value;
                    if (typeof message === "string") {
                        if (["username", "email", "password", "password_confirm", "birthdate"].includes(key)) {
                            newFieldErrors[key] = message;
                        } else if (["non_field_errors", "detail"].includes(key)) {
                            generalValidationMessage = message;
                        }
                    }
                });
            }

            if (Object.keys(newFieldErrors).length > 0) {
                setFieldErrors(newFieldErrors);
                return;
            }

            const serverMessage =
                generalValidationMessage ||
                apiError?.message ||
                responseBody?.message ||
                responseBody?.detail ||
                (typeof apiError === "string" ? apiError : "");
            setError(serverMessage || "Registration failed. Please check your details.");
        }
    };

    const PasswordRule = ({ isValid, text }) => (
        <View style={styles.ruleContainer}>
            {isValid ? (
                <Check color={colors.success} size={14} />
            ) : (
                <X color="#EF4444" size={14} />
            )}
            <Text style={[styles.ruleText, isValid ? styles.ruleValid : styles.ruleInvalid]}>
                {text}
            </Text>
        </View>
    );

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.container}
        >
            <ImageBackground
                source={require('../../../assets/images/wmsu_landing_page_background.jpg')}
                style={styles.backgroundImage}
                imageStyle={{ opacity: 0.3 }}
                resizeMode="cover"
            >
                <View style={styles.overlay} />

                <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
                    
                    <View
                        style={[
                            styles.innerContentWrapper,
                            { paddingBottom: bottomInset },
                        ]}
                    >
                        <View style={styles.headerContainer}>
                            <View style={styles.logoBox}>
                                <Image 
                                    source={logoSource} 
                                    style={{ width: 100, height: 100, resizeMode: 'contain' }} 
                                />
                            </View>
                            <Text style={styles.welcomeText}>{appName}</Text>
                            <Text style={styles.subtitleText}>
                                Create your account
                            </Text>
                        </View>

                        <View style={styles.formCard}>
                            {error ? <Text style={styles.error}>{error}</Text> : null}

                            <View style={styles.inputWrapper}>
                                <View style={[styles.inputContainer, fieldErrors.username && styles.inputError]}>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Username"
                                        placeholderTextColor="#94A3B8"
                                        value={formData.username}
                                        onChangeText={(text) =>
                                            handleChange("username", text)
                                        }
                                        autoCapitalize="none"
                                    />
                                </View>
                                {fieldErrors.username && (
                                    <Text style={styles.errorText}>
                                        {fieldErrors.username}
                                    </Text>
                                )}
                            </View>

                            <View style={styles.inputWrapper}>
                                <View style={[styles.inputContainer, fieldErrors.email && styles.inputError]}>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Email Address"
                                        placeholderTextColor="#94A3B8"
                                        value={formData.email}
                                        onChangeText={(text) => handleChange("email", text)}
                                        keyboardType="email-address"
                                        autoCapitalize="none"
                                    />
                                </View>
                                {fieldErrors.email && (
                                    <Text style={styles.errorText}>
                                        {fieldErrors.email}
                                    </Text>
                                )}
                            </View>

                            {/* Optional label above name fields */}
                            <Text style={styles.optionalLabel}>Optional</Text>

                            <View style={styles.nameRow}>
                                <View style={[styles.inputWrapper, styles.nameField]}>
                                    <View style={styles.inputContainer}>
                                        <TextInput
                                            style={styles.input}
                                            placeholder="First Name"
                                            placeholderTextColor="#94A3B8"
                                            value={formData.first_name}
                                            onChangeText={(text) =>
                                                handleChange("first_name", text)
                                            }
                                        />
                                    </View>
                                </View>
                                <View style={[styles.inputWrapper, styles.middleInitialField]}>
                                    <View style={[styles.inputContainer, styles.middleInitialContainer]}>
                                        <TextInput
                                            style={[styles.input, styles.middleInitialInput]}
                                            placeholder="M.I."
                                            placeholderTextColor="#94A3B8"
                                            value={formData.middle_initial}
                                            onChangeText={(text) =>
                                                handleChange("middle_initial", text.toUpperCase())
                                            }
                                            maxLength={1}
                                        />
                                    </View>
                                </View>
                                <View style={[styles.inputWrapper, styles.nameField]}>
                                    <View style={styles.inputContainer}>
                                        <TextInput
                                            style={styles.input}
                                            placeholder="Last Name"
                                            placeholderTextColor="#94A3B8"
                                            value={formData.last_name}
                                            onChangeText={(text) =>
                                                handleChange("last_name", text)
                                            }
                                        />
                                    </View>
                                </View>
                            </View>

                            {/* Birthdate field - Calendar Picker */}
                            <View style={styles.inputWrapper}>
                                <TouchableOpacity
                                    onPress={() => setShowBirthdatePicker(true)}
                                    style={[
                                        styles.inputContainer,
                                        fieldErrors.birthdate && styles.inputError,
                                    ]}
                                    accessibilityRole="button"
                                    accessibilityLabel="Select birthdate"
                                >
                                    <Text
                                        style={[
                                            styles.birthdateText,
                                            !formData.birthdate && styles.inputPlaceholder,
                                        ]}
                                    >
                                        {formData.birthdate
                                            ? formatDateDisplay(formData.birthdate)
                                            : "Select Birthdate"}
                                    </Text>
                                    <Calendar color="#94A3B8" size={18} />
                                </TouchableOpacity>
                                {fieldErrors.birthdate && (
                                    <Text style={styles.errorText}>
                                        {fieldErrors.birthdate}
                                    </Text>
                                )}
                            </View>

                            {showBirthdatePicker && (
                                <DatePickerModal
                                    value={formData.birthdate}
                                    title="Select Birthdate"
                                    maximumDate={getAdultCutoffDate()}
                                    onCancel={() => setShowBirthdatePicker(false)}
                                    onConfirm={(birthdate) => {
                                        handleChange("birthdate", birthdate);
                                        setShowBirthdatePicker(false);
                                    }}
                                />
                            )}

                            <View style={styles.inputWrapper}>
                                <View style={[styles.inputContainer, fieldErrors.password && styles.inputError]}>
                                    <TextInput
                                        style={styles.passwordInput}
                                        placeholder="Password"
                                        placeholderTextColor="#94A3B8"
                                        value={formData.password}
                                        onChangeText={(text) =>
                                            handleChange("password", text)
                                        }
                                        secureTextEntry={!showPassword}
                                    />
                                    <TouchableOpacity
                                        style={styles.eyeIcon}
                                        onPress={() => setShowPassword(!showPassword)}
                                    >
                                        {showPassword ? (
                                            <EyeOff color="#94A3B8" size={20} />
                                        ) : (
                                            <Eye color="#94A3B8" size={20} />
                                        )}
                                    </TouchableOpacity>
                                </View>
                                
                                {/* Password validation rules in rows */}
                                <View style={styles.passwordRulesContainer}>
                                    <PasswordRule isValid={isLengthValid} text="8+ characters" />
                                    <PasswordRule isValid={isUpperValid} text="1 uppercase letter" />
                                    <PasswordRule isValid={isLowerValid} text="1 lowercase letter" />
                                    <PasswordRule isValid={isNumberValid} text="1 number" />
                                    <PasswordRule isValid={isSpecialValid} text="1 special character" />
                                </View>

                                {fieldErrors.password && (
                                    <Text style={styles.errorText}>
                                        {fieldErrors.password}
                                    </Text>
                                )}
                            </View>

                            <View style={styles.inputWrapper}>
                                <View style={[styles.inputContainer, fieldErrors.password_confirm && styles.inputError]}>
                                    <TextInput
                                        style={styles.passwordInput}
                                        placeholder="Confirm Password"
                                        placeholderTextColor="#94A3B8"
                                        value={formData.password_confirm}
                                        onChangeText={(text) =>
                                            handleChange("password_confirm", text)
                                        }
                                        secureTextEntry={!showConfirmPassword}
                                    />
                                    <TouchableOpacity
                                        style={styles.eyeIcon}
                                        onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                                    >
                                        {showConfirmPassword ? (
                                            <EyeOff color="#94A3B8" size={20} />
                                        ) : (
                                            <Eye color="#94A3B8" size={20} />
                                        )}
                                    </TouchableOpacity>
                                </View>
                                {fieldErrors.password_confirm && (
                                    <Text style={styles.errorText}>
                                        {fieldErrors.password_confirm}
                                    </Text>
                                )}
                            </View>

                            <ARButton
                                title="Register"
                                onPress={handleRegister}
                                isLoading={isLoading}
                                variant="primary"
                                style={styles.mainButton}
                            />

                            <View style={styles.switchContainer}>
                                <Text style={styles.switchText}>Already have an account? </Text>
                                <Link href="/(auth)/login" asChild>
                                    <TouchableOpacity>
                                        <Text style={[styles.switchLink, { color: primaryColor }]}>Log In</Text>
                                    </TouchableOpacity>
                                </Link>
                            </View>
                        </View>
                    </View>
                </ScrollView>
            </ImageBackground>
        </KeyboardAvoidingView>
    );
}

const createStyles = (colors, spacing, radius, typography) => StyleSheet.create({
    container: {
        flex: 1,
    },
    backgroundImage: {
        flex: 1,
        width: '100%',
        height: '100%',
    },
    overlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0, 0, 0, 0.5)', 
    },
    scrollContent: {
        flexGrow: 1,
        justifyContent: 'flex-end',
    },
    innerContentWrapper: {
        width: '100%',
        paddingHorizontal: 20,
        paddingBottom: 40,
        alignItems: 'center',
    },
    headerContainer: {
        width: '100%',
        marginBottom: 25,
        paddingHorizontal: 10,
        marginTop: 40,
    },
    logoBox: {
        marginBottom: 10,
        alignSelf: 'center',
    },
    welcomeText: {
        fontFamily: fonts.heading.bold,
        fontSize: 36,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: 0.5,
        textShadowColor: 'rgba(0, 0, 0, 0.3)',
        textShadowOffset: { width: 0, height: 2 },
        textShadowRadius: 4,
    },
    subtitleText: {
        fontFamily: fonts.body.regular,
        fontSize: 16,
        color: '#E2E8F0',
        marginTop: 5,
        fontWeight: '500',
    },
    formCard: {
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderRadius: 6,
        paddingVertical: 30,
        paddingHorizontal: 25,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.25,
        shadowRadius: 15,
        elevation: 10,
    },
    row: {
        flexDirection: "row",
        justifyContent: "space-between",
    },
    inputWrapper: {
        marginBottom: 15,
    },
    inputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F1F5F9',
        borderRadius: 6,
        height: 56,
        paddingHorizontal: 15,
        borderWidth: 1,
        borderColor: 'transparent',
    },
    inputError: {
        borderColor: '#EF4444',
        backgroundColor: '#FEF2F2',
    },
    input: {
        fontFamily: fonts.body.regular,
        flex: 1,
        fontSize: 16,
        color: '#0F172A',
        height: '100%',
    },
    passwordInput: {
        fontFamily: fonts.body.regular,
        flex: 1,
        fontSize: 16,
        color: '#0F172A',
        height: '100%',
    },
    eyeIcon: {
        padding: 10,
    },
    passwordRulesContainer: {
        marginTop: 8,
        flexDirection: "column",
        gap: 4,
        paddingHorizontal: 4,
    },
    ruleContainer: {
        flexDirection: "row",
        alignItems: "center",
        marginVertical: 2,
    },
    ruleText: {
        fontSize: 11,
        marginLeft: 6,
        fontWeight: '500',
    },
    ruleValid: {
        color: colors.success,
    },
    ruleInvalid: {
        color: '#64748B',
    },
    errorText: {
        color: '#EF4444',
        fontSize: 12,
        marginLeft: 5,
        marginTop: 4,
        fontWeight: '500'
    },
    error: {
        color: '#EF4444',
        marginBottom: 15,
        textAlign: "center",
        fontSize: 14,
        fontWeight: "600",
        backgroundColor: "#FEF2F2",
        padding: 12,
        borderRadius: 6,
        overflow: 'hidden',
    },
    optionalLabel: {
        fontSize: 11,
        color: '#64748B',
        fontWeight: '600',
        letterSpacing: 0.5,
        marginBottom: 8,
        marginLeft: 2,
        textTransform: 'uppercase',
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: 15,
    },
    nameField: {
        flex: 1,
    },
    middleInitialField: {
        width: 64,
        marginHorizontal: 6,
    },
    middleInitialContainer: {
        paddingHorizontal: 8,
    },
    middleInitialInput: {
        textAlign: 'center',
    },
    inputPlaceholder: {
        color: '#94A3B8',
    },
    birthdateText: {
        flex: 1,
        fontFamily: fonts.body.regular,
        fontSize: 16,
        color: '#0F172A',
    },
    mainButton: {
        borderRadius: 6,
        height: 56,
        marginTop: 5,
        marginBottom: 20,
    },
    switchContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
    },
    switchText: {
        color: '#64748B',
        fontSize: 14,
        fontWeight: '500',
    },
    switchLink: {
        color: colors.primary,
        fontSize: 14,
        fontWeight: '700',
    },
});
