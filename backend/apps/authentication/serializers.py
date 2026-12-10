from rest_framework import serializers
from django.db import models
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from .models import User, EmailOTP, Avatar


class UserSerializer(serializers.ModelSerializer):
    rank_info = serializers.SerializerMethodField()
    profile_image = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'middle_initial', 'last_name', 'birthdate',
            'role', 'email_verified', 'exploration_points', 'avatar_id',
            'avatar_url', 'profile_image', 'streak_count', 'last_login_date',
            'is_active', 'date_joined', 'rank_info'
        ]
        read_only_fields = [
            'id', 'role', 'email_verified', 'exploration_points',
            'streak_count', 'last_login_date', 'date_joined', 'is_active',
            'avatar_url'
        ]

    def get_rank_info(self, obj):
        from apps.gamification.utils import get_rank_info
        return get_rank_info(obj.exploration_points)

    def get_profile_image(self, obj):
        if obj.profile_image:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.profile_image.url)
            return obj.profile_image.url
        return None

    def get_avatar_url(self, obj):
        if obj.avatar_id:
            try:
                avatar = Avatar.objects.filter(id=obj.avatar_id).first()
                if avatar and avatar.image:
                    request = self.context.get('request')
                    if request:
                        return request.build_absolute_uri(avatar.image.url)
                    return avatar.image.url
            except (ValueError, Exception):
                pass
        return None


class RegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    password_confirm = serializers.CharField(write_only=True)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    middle_initial = serializers.CharField(max_length=5, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    birthdate = serializers.DateField(required=True)

    def validate_username(self, value):
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError('Username already exists.')
        return value

    def validate_email(self, value):
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError('Email already registered.')
        return value

    def validate_birthdate(self, value):
        from datetime import date
        today = date.today()
        age = today.year - value.year - ((today.month, today.day) < (value.month, value.day))
        if age < 18:
            raise serializers.ValidationError('You must be at least 18 years old to register.')
        return value

    def validate(self, data):
        if data['password'] != data['password_confirm']:
            raise serializers.ValidationError({'password_confirm': 'Passwords do not match.'})

        # Enforce password complexity
        try:
            validate_password(data['password'])
        except Exception as e:
            raise serializers.ValidationError({'password': list(e.messages)})

        return data

    def create(self, validated_data):
        validated_data.pop('password_confirm')
        user = User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=validated_data.get('first_name', ''),
            middle_initial=validated_data.get('middle_initial', ''),
            last_name=validated_data.get('last_name', ''),
            birthdate=validated_data.get('birthdate'),
            role='student',
            is_active=False  # Inactive until email verified
        )
        return user


class VerifyOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(max_length=6)
    
    def validate(self, data):
        email = data.get('email')
        otp = data.get('otp')
        
        try:
            otp_obj = EmailOTP.objects.filter(
                email=email,
                otp=otp,
                is_used=False
            ).latest('created_at')
            
            if not otp_obj.is_valid():
                raise serializers.ValidationError('OTP has expired.')
            
            data['otp_obj'] = otp_obj
        except EmailOTP.DoesNotExist:
            raise serializers.ValidationError('Invalid OTP.')
        
        return data


class ResendOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()


from django.db import models


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)
    reactivate = serializers.BooleanField(required=False, default=False)
    
    def validate(self, data):
        username = data.get('username')
        password = data.get('password')
        reactivate = data.get('reactivate', False)
        
        if not username or not password:
            raise serializers.ValidationError('Username and password are required.')
        
        user = authenticate(username=username, password=password)
        
        if user:
            if not user.is_active:
                raise serializers.ValidationError({'account_deactivated': True, 'detail': 'Your account is currently deactivated.'})
            data['user'] = user
            return data

        # If authenticate returned None, check if user exists and is inactive with correct password
        candidate = User.objects.filter(models.Q(username__iexact=username) | models.Q(email__iexact=username)).first()
        if candidate and candidate.check_password(password):
            if not candidate.email_verified:
                raise serializers.ValidationError({
                    'email_not_verified': True,
                    'email': candidate.email,
                    'detail': 'Email not verified. Please verify your email before logging in.'
                })
            
            if not candidate.is_active:
                if reactivate:
                    candidate.is_active = True
                    candidate.save(update_fields=['is_active'])
                    data['user'] = candidate
                    data['reactivated'] = True
                    return data
                else:
                    raise serializers.ValidationError({
                        'account_deactivated': True,
                        'detail': 'Your account is currently deactivated. Would you like to reactivate it and log in?'
                    })

        raise serializers.ValidationError('Invalid username or password.')


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True, write_only=True)
    new_password = serializers.CharField(required=True, write_only=True, min_length=8)
    new_password_confirm = serializers.CharField(required=True, write_only=True)

    def validate(self, data):
        if data['new_password'] != data['new_password_confirm']:
            raise serializers.ValidationError({'new_password_confirm': 'New passwords do not match.'})
        if data['old_password'] == data['new_password']:
            raise serializers.ValidationError({'new_password': 'New password must be different from current password.'})
        try:
            validate_password(data['new_password'])
        except Exception as e:
            raise serializers.ValidationError({'new_password': list(e.messages)})
        return data


class DeactivateAccountSerializer(serializers.Serializer):
    password = serializers.CharField(required=True, write_only=True)


class CreateProfessionalSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    
    def validate_username(self, value):
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError('Username already exists.')
        return value
    
    def validate_email(self, value):
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError('Email already registered.')
        return value
        
    def validate(self, data):
        try:
            validate_password(data.get('password'))
        except Exception as e:
            raise serializers.ValidationError({'password': list(e.messages)})
        return data
    
    def create(self, validated_data):
        user = User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=validated_data.get('first_name', ''),
            last_name=validated_data.get('last_name', ''),
            role='professional',
            is_active=True,
            email_verified=True
        )
        return user


class AdminCreateUserSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=User.Role.choices, default=User.Role.STUDENT)
    profile_image = serializers.ImageField(required=False, allow_null=True)

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError('Username already exists.')
        return value

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError('Email already registered.')
        return value

    def validate(self, data):
        try:
            validate_password(data.get('password'))
        except Exception as e:
            raise serializers.ValidationError({'password': list(e.messages)})
        return data

    def create(self, validated_data):
        profile_image = validated_data.pop('profile_image', None)
        user = User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=validated_data.get('first_name', ''),
            last_name=validated_data.get('last_name', ''),
            role=validated_data.get('role', User.Role.STUDENT),
            is_active=True,
            email_verified=True,
        )
        if profile_image:
            user.profile_image = profile_image
            user.save(update_fields=['profile_image'])
        return user


class ForgotPasswordSerializer(serializers.Serializer):
    email = serializers.CharField(required=True)

    def validate_email(self, value):
        val = value.strip().lower()
        if not val:
            raise serializers.ValidationError("Email or username is required.")
        return val


class ResetPasswordSerializer(serializers.Serializer):
    email = serializers.CharField(required=True)
    otp = serializers.CharField(required=True, max_length=6, min_length=6)
    new_password = serializers.CharField(required=True, write_only=True, min_length=8)
    new_password_confirm = serializers.CharField(required=True, write_only=True)

    def validate(self, data):
        email = data.get('email', '').strip().lower()
        otp = data.get('otp', '').strip()
        new_password = data.get('new_password')
        new_password_confirm = data.get('new_password_confirm')

        if new_password != new_password_confirm:
            raise serializers.ValidationError({'new_password_confirm': 'Passwords do not match.'})

        try:
            validate_password(new_password)
        except Exception as e:
            raise serializers.ValidationError({'new_password': list(e.messages)})

        user = User.objects.filter(models.Q(email__iexact=email) | models.Q(username__iexact=email)).first()
        if not user:
            raise serializers.ValidationError({'email': 'No account found with this email or username.'})

        target_email = user.email.lower()
        try:
            otp_obj = EmailOTP.objects.filter(
                email__iexact=target_email,
                otp=otp,
                is_used=False
            ).latest('created_at')

            if not otp_obj.is_valid():
                raise serializers.ValidationError({'otp': 'Verification code has expired. Please request a new one.'})

            data['otp_obj'] = otp_obj
        except EmailOTP.DoesNotExist:
            raise serializers.ValidationError({'otp': 'Invalid verification code.'})

        data['user'] = user
        return data


class AvatarSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Avatar
        fields = ['id', 'image', 'image_url', 'created_at', 'updated_at']
        read_only_fields = ['id', 'image_url', 'created_at', 'updated_at']
        extra_kwargs = {
            'image': {'write_only': True, 'required': True},
        }

    def get_image_url(self, obj):
        if obj.image:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.image.url)
            return obj.image.url
        return None

