from django.db import transaction
from django.db.models import Exists, OuterRef
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from django.http import FileResponse, Http404, HttpResponse
from rest_framework import status
from django.utils import timezone
import csv
import io
from apps.authentication.permissions import IsAdminRole
from apps.api.responses import success_response, error_response
from apps.api.errors import ErrorCodes
from apps.geofencing.serializers import LocationValidationSerializer
from apps.geofencing.utils import calculate_distance
from apps.api.models import Notification, SystemSetting
from cloudinary.exceptions import BadRequest
from .models import Building, Geofence, BuildingUnlock, BuildingAsset, Department
from .serializers import (
    BuildingSerializer,
    BuildingWriteSerializer,
    GeofenceSerializer,
    GeofenceWriteSerializer,
    BuildingUnlockSerializer,
    UnlockedBuildingSerializer,
    BuildingAssetSerializer,
    DepartmentSerializer,
    DepartmentWriteSerializer
)

# First-time discovery reward. This is deliberately the smallest tier in the
# EXP economy: a geofence unlock happens automatically while walking, so it
# must pay less than a quiz answer or a quest. 25 EXP also lines up with the
# rank curve (4 unlocks = 100 EXP = Explorer) and 15 buildings can only ever
# yield 375 EXP, so unlocks alone can never reach the top ranks.
DISCOVERY_EXP_REWARD = 25


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def department_list_create(request):
    if request.method == 'GET':
        if getattr(request.user, 'is_admin_role', False):
            departments = Department.objects.all()
        else:
            departments = Department.objects.filter(is_active=True)
        serializer = DepartmentSerializer(departments, many=True)
        return success_response(serializer.data)

    elif request.method == 'POST':
        if not request.user.is_admin_role:
            return error_response(ErrorCodes.PERMISSION_DENIED, 'Admin access required', status_code=status.HTTP_403_FORBIDDEN)

        serializer = DepartmentWriteSerializer(data=request.data)
        if serializer.is_valid():
            department = serializer.save()
            return success_response(DepartmentSerializer(department).data, status_code=status.HTTP_201_CREATED)
        return error_response(ErrorCodes.VALIDATION_ERROR, 'Invalid department data', status_code=status.HTTP_400_BAD_REQUEST, details=serializer.errors)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def department_detail(request, id):
    try:
        department = Department.objects.get(id=id)
    except Department.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Department not found', status_code=status.HTTP_404_NOT_FOUND)

    if request.method == 'GET':
        serializer = DepartmentSerializer(department)
        return success_response(serializer.data)

    elif request.method == 'PATCH':
        if not getattr(request.user, 'is_authenticated', False):
            return error_response(ErrorCodes.UNAUTHORIZED, 'Authentication credentials were not provided.', status_code=status.HTTP_401_UNAUTHORIZED)
        if not getattr(request.user, 'is_admin_role', False):
            return error_response(ErrorCodes.PERMISSION_DENIED, 'Admin access required', status_code=status.HTTP_403_FORBIDDEN)

        serializer = DepartmentWriteSerializer(department, data=request.data, partial=True)
        if serializer.is_valid():
            department = serializer.save()
            return success_response(DepartmentSerializer(department).data)
        return error_response(ErrorCodes.VALIDATION_ERROR, 'Invalid department data', status_code=status.HTTP_400_BAD_REQUEST, details=serializer.errors)

    elif request.method == 'DELETE':
        if not getattr(request.user, 'is_authenticated', False):
            return error_response(ErrorCodes.UNAUTHORIZED, 'Authentication credentials were not provided.', status_code=status.HTTP_401_UNAUTHORIZED)
        if not getattr(request.user, 'is_admin_role', False):
            return error_response(ErrorCodes.PERMISSION_DENIED, 'Admin access required', status_code=status.HTTP_403_FORBIDDEN)

        department.delete()
        return success_response({'message': 'Department deleted successfully'}, status_code=status.HTTP_204_NO_CONTENT)


def _annotate_unlock_state(queryset, user):
    """Annotate a building queryset with whether a student has unlocked it.

    Keeps BuildingSerializer's model_url gating from issuing one query per
    building. Non-student roles never need the annotation.
    """
    if not getattr(user, 'is_student_role', False):
        return queryset
    return queryset.annotate(
        user_has_unlock=Exists(
            BuildingUnlock.effective_for(user).filter(building=OuterRef('pk'))
        )
    )


@api_view(['GET'])
@permission_classes([AllowAny])
def public_buildings_list(request):
    """
    Public showcase payload for the landing page Digital Twin map.

    Returns only display-safe fields for active, visible buildings, plus the
    3D model URL so the landing page can preview a building when its marker is
    tapped. QR secrets and user-specific unlock state are never included.
    """
    buildings = (
        Building.objects.select_related('primary_department')
        .prefetch_related('geofences')
        .filter(status='VISIBLE', is_active=True)
        .order_by('name')
    )

    data = []
    for building in buildings:
        model_url = None
        if building.model_file:
            model_url = request.build_absolute_uri(building.model_file.url)

        geofences = [
            {
                'id': str(g.id),
                'latitude': float(g.latitude),
                'longitude': float(g.longitude),
                'radius_meters': float(g.radius_meters),
                'is_active': g.is_active,
            }
            for g in building.geofences.all()
            if g.is_active
        ]

        data.append({
            'id': str(building.id),
            'name': building.name,
            'slug': building.slug,
            'description': building.description,
            'latitude': float(building.latitude) if building.latitude is not None else None,
            'longitude': float(building.longitude) if building.longitude is not None else None,
            'status': building.status,
            'is_active': building.is_active,
            'model_url': model_url,
            'has_model': bool(building.model_file),
            'primary_department': (
                {
                    'id': str(building.primary_department.id),
                    'name': building.primary_department.name,
                    'code': building.primary_department.code,
                    'color_hex': building.primary_department.color_hex,
                }
                if building.primary_department
                else None
            ),
            'geofences': geofences,
        })

    return success_response(data)


@api_view(['GET', 'POST'])
@permission_classes([AllowAny])
def building_list_create(request):
    if request.method == 'GET':
        if getattr(request.user, 'is_admin_role', False):
            buildings = Building.objects.prefetch_related('geofences', 'departments').select_related('primary_department').all()
        else:
            buildings = Building.objects.prefetch_related('geofences', 'departments').select_related('primary_department').filter(status__in=['VISIBLE', 'MAINTENANCE'])
        buildings = _annotate_unlock_state(buildings, request.user)
        serializer = BuildingSerializer(buildings, many=True, context={'request': request})
        return success_response(serializer.data)
    
    elif request.method == 'POST':
        if not getattr(request.user, 'is_authenticated', False):
            return error_response(ErrorCodes.UNAUTHORIZED, 'Authentication credentials were not provided.', status_code=status.HTTP_401_UNAUTHORIZED)
        if not getattr(request.user, 'is_admin_role', False):
            return error_response(ErrorCodes.PERMISSION_DENIED, 'Admin access required', status_code=status.HTTP_403_FORBIDDEN)
        
        serializer = BuildingWriteSerializer(data=request.data)
        if serializer.is_valid():
            try:
                building = serializer.save()
            except BadRequest as e:
                error_msg = str(e)
                import re
                match = re.search(r"File size too large\. Got (\d+)\. Maximum is (\d+)\.", error_msg)
                if match:
                    got_mb = int(match.group(1)) / (1024 * 1024)
                    max_mb = int(match.group(2)) / (1024 * 1024)
                    error_msg = f"File size too large. Got {got_mb:.2f} MB. Maximum is {max_mb:.0f} MB."
                return error_response(ErrorCodes.UPLOAD_FAILED, error_msg, status_code=status.HTTP_400_BAD_REQUEST)
                
            Notification.objects.create(
                title="Building Created",
                message=f"New building '{building.name}' was created by {request.user.email}.",
                type="BUILDING"
            )
            return success_response(BuildingSerializer(building, context={'request': request}).data, status_code=status.HTTP_201_CREATED)
        return error_response(ErrorCodes.VALIDATION_ERROR, 'Invalid building data', status_code=status.HTTP_400_BAD_REQUEST, details=serializer.errors)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([AllowAny])
def building_detail(request, id):
    queryset = Building.objects.all()
    if request.method == 'GET':
        queryset = _annotate_unlock_state(queryset, request.user)
    try:
        building = queryset.get(id=id)
    except Building.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Building not found', status_code=status.HTTP_404_NOT_FOUND)
    
    if request.method == 'GET':
        if building.status not in ['VISIBLE', 'MAINTENANCE'] and not getattr(request.user, 'is_admin_role', False):
            return error_response(ErrorCodes.NOT_FOUND, 'Building not found', status_code=status.HTTP_404_NOT_FOUND)
        serializer = BuildingSerializer(building, context={'request': request})
        return success_response(serializer.data)
    
    elif request.method == 'PATCH':
        if not request.user.is_admin_role:
            return error_response(ErrorCodes.PERMISSION_DENIED, 'Admin access required', status_code=status.HTTP_403_FORBIDDEN)
        
        serializer = BuildingWriteSerializer(building, data=request.data, partial=True)
        if serializer.is_valid():
            try:
                building = serializer.save()
            except BadRequest as e:
                error_msg = str(e)
                import re
                match = re.search(r"File size too large\. Got (\d+)\. Maximum is (\d+)\.", error_msg)
                if match:
                    got_mb = int(match.group(1)) / (1024 * 1024)
                    max_mb = int(match.group(2)) / (1024 * 1024)
                    error_msg = f"File size too large. Got {got_mb:.2f} MB. Maximum is {max_mb:.0f} MB."
                return error_response(ErrorCodes.UPLOAD_FAILED, error_msg, status_code=status.HTTP_400_BAD_REQUEST)
                
            Notification.objects.create(
                title="Building Updated",
                message=f"Building '{building.name}' was updated by {request.user.email}.",
                type="BUILDING"
            )
            return success_response(BuildingSerializer(building, context={'request': request}).data)
        return error_response(ErrorCodes.VALIDATION_ERROR, 'Invalid building data', status_code=status.HTTP_400_BAD_REQUEST, details=serializer.errors)
    
    elif request.method == 'DELETE':
        if not request.user.is_admin_role:
            return error_response(ErrorCodes.PERMISSION_DENIED, 'Admin access required', status_code=status.HTTP_403_FORBIDDEN)
        
        building_name = building.name
        building.delete()
        Notification.objects.create(
            title="Building Deleted",
            message=f"Building '{building_name}' was deleted by {request.user.email}.",
            type="BUILDING"
        )
        return success_response({'message': 'Building deleted successfully'}, status_code=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAdminRole])
def building_export_csv(request):
    """Export every building and its details as a UTF-8 CSV.

    Admin-only. Exports the full catalogue (all statuses, including drafts)
    rather than the current page/filtered view, mirroring the reports export
    pattern so the file is never truncated by client-side pagination.
    """
    buildings = (
        Building.objects.select_related('primary_department')
        .prefetch_related('departments', 'geofences')
        .order_by('name')
    )

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow([
        'Name', 'Slug', 'Status', 'Active', 'Latitude', 'Longitude',
        'Primary Department', 'Departments', 'Geofence Latitude',
        'Geofence Longitude', 'Geofence Radius (m)', 'Description',
        'Has 3D Model', 'Model Version', 'Model File Size (MB)',
        'Model Active', 'Image URL', 'QR Code Secret', 'Created At',
        'Updated At',
    ])

    for building in buildings:
        geofence = next(
            (g for g in building.geofences.all() if g.is_active), None
        )
        image_url = (
            request.build_absolute_uri(building.image.url)
            if building.image else ''
        )
        model_size_mb = (
            round(building.model_file_size / (1024 * 1024), 2)
            if building.model_file_size else ''
        )
        created_at = (
            timezone.localtime(building.created_at).strftime('%Y-%m-%d %H:%M:%S')
            if building.created_at else ''
        )
        updated_at = (
            timezone.localtime(building.updated_at).strftime('%Y-%m-%d %H:%M:%S')
            if building.updated_at else ''
        )

        writer.writerow([
            building.name,
            building.slug,
            building.get_status_display(),
            'Yes' if building.is_active else 'No',
            building.latitude if building.latitude is not None else '',
            building.longitude if building.longitude is not None else '',
            building.primary_department.name if building.primary_department else '',
            '; '.join(d.name for d in building.departments.all()),
            geofence.latitude if geofence else '',
            geofence.longitude if geofence else '',
            geofence.radius_meters if geofence else '',
            building.description,
            'Yes' if building.model_file else 'No',
            building.model_version,
            model_size_mb,
            'Yes' if building.model_active else 'No',
            image_url,
            str(building.qr_code_secret),
            created_at,
            updated_at,
        ])

    filename = f"arquest-buildings-{timezone.now().date().isoformat()}.csv"
    response = HttpResponse(
        '\ufeff' + buffer.getvalue(),
        content_type='text/csv; charset=utf-8',
    )
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def building_geofence(request, id):
    try:
        building = Building.objects.get(id=id)
    except Building.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Building not found', status_code=status.HTTP_404_NOT_FOUND)
    
    if request.method == 'GET':
        geofence = building.geofences.filter(is_active=True).first()
        if geofence:
            serializer = GeofenceSerializer(geofence)
            return success_response(serializer.data)
        return success_response(None)
    
    elif request.method == 'POST':
        if not request.user.is_admin_role:
            return error_response(ErrorCodes.PERMISSION_DENIED, 'Admin access required', status_code=status.HTTP_403_FORBIDDEN)
        
        serializer = GeofenceWriteSerializer(data=request.data)
        if serializer.is_valid():
            geofence = serializer.save(building=building)
            return success_response(GeofenceSerializer(geofence).data, status_code=status.HTTP_201_CREATED)
        return error_response(ErrorCodes.VALIDATION_ERROR, 'Invalid geofence data', status_code=status.HTTP_400_BAD_REQUEST, details=serializer.errors)


@api_view(['PATCH'])
@permission_classes([IsAdminRole])
def geofence_update(request, id):
    try:
        geofence = Geofence.objects.get(id=id)
    except Geofence.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Geofence not found', status_code=status.HTTP_404_NOT_FOUND)
    
    serializer = GeofenceWriteSerializer(geofence, data=request.data, partial=True)
    if serializer.is_valid():
        geofence = serializer.save()
        return success_response(GeofenceSerializer(geofence).data)
    return error_response(ErrorCodes.VALIDATION_ERROR, 'Invalid geofence data', status_code=status.HTTP_400_BAD_REQUEST, details=serializer.errors)




@api_view(['POST'])
@permission_classes([IsAuthenticated])
def unlock_building(request):
    if request.user.is_visitor_role:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'Visitors cannot unlock buildings', status_code=status.HTTP_403_FORBIDDEN)

    if not SystemSetting.get_settings().enable_gps:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'GPS unlocking is disabled by the administrator.', status_code=status.HTTP_403_FORBIDDEN)

    serializer = LocationValidationSerializer(data=request.data)
    if not serializer.is_valid():
        return error_response(ErrorCodes.INVALID_INPUT, 'Invalid location data', status_code=400, details=serializer.errors)

    user_lat = serializer.validated_data['latitude']
    user_lon = serializer.validated_data['longitude']
    accuracy = serializer.validated_data['accuracy_meters']

    active_buildings = Building.objects.filter(is_active=True, status__in=['VISIBLE', 'MAINTENANCE']).prefetch_related('geofences')
    
    for building in active_buildings:
        geofences = [g for g in building.geofences.all() if g.is_active]
        geofence = geofences[0] if geofences else None
        if not geofence:
            continue

        distance = calculate_distance(
            user_lat, user_lon,
            float(geofence.latitude), float(geofence.longitude)
        )

        radius = float(geofence.radius_meters)
        
        if distance <= radius:
            if building.status == 'MAINTENANCE':
                return error_response(ErrorCodes.MAINTENANCE, 'This building is currently under maintenance and cannot be unlocked.', status_code=status.HTTP_400_BAD_REQUEST)

            # Server-side Time-Distance Speed Validation
            last_unlock = BuildingUnlock.objects.filter(user=request.user, is_demo=False).exclude(building=building).order_by('-last_validated_at').first()
            if last_unlock:
                last_geofence = last_unlock.building.geofences.filter(is_active=True).first()
                if last_geofence:
                    dist_between = calculate_distance(
                        float(geofence.latitude), float(geofence.longitude),
                        float(last_geofence.latitude), float(last_geofence.longitude)
                    )
                    time_diff = (timezone.now() - last_unlock.last_validated_at).total_seconds()
                    if time_diff > 0:
                        speed = dist_between / time_diff
                        if speed > 50:  # > 50 m/s (approx 180 km/h) is impossible walking/driving on campus
                            return error_response(ErrorCodes.SPEED_VIOLATION, 'Movement too fast, spoofing detected.', status_code=400)

            unlock, created = BuildingUnlock.objects.get_or_create(
                user=request.user,
                building=building,
                is_demo=False,
                defaults={'source': 'geofence'}
            )
            if not created:
                unlock.last_validated_at = timezone.now()
                unlock.save(update_fields=['last_validated_at'])

            # First-time discovery reward, awarded before the badge check so a
            # +25 that pushes the student over 100/500/1000 EXP can also earn
            # the matching points badge in this same response.
            exp_awarded = 0
            if created and request.user.is_student_role:
                request.user.gain_exp(DISCOVERY_EXP_REWARD)
                exp_awarded = DISCOVERY_EXP_REWARD

            newly_earned_badges = []
            if created:
                from apps.gamification.views import check_and_award_badges
                newly_earned_badges = check_and_award_badges(request.user)

            serializer = BuildingUnlockSerializer(unlock)
            data = serializer.data
            data['newly_earned_badges'] = newly_earned_badges
            data['newly_unlocked'] = created  # True = first unlock, False = already had access
            data['exp_awarded'] = exp_awarded
            data['total_points'] = request.user.exploration_points
            return success_response(data)
    
    return error_response(ErrorCodes.GEOFENCE_OUTSIDE, 'Not inside any building geofence', status_code=400)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def unlock_building_qr(request):
    demo_mode = BuildingUnlock.is_demo_mode_active()

    if not SystemSetting.get_settings().enable_qr:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'QR scanning is disabled by the administrator.', status_code=status.HTTP_403_FORBIDDEN)

    # Demo Mode is an exhibit workflow, so guests may scan too. Normal mode
    # keeps the existing visitor restriction.
    if request.user.is_visitor_role and not demo_mode:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'Visitors cannot unlock buildings', status_code=status.HTTP_403_FORBIDDEN)

    qr_secret = request.data.get('qr_code_secret')
    if not qr_secret:
        return error_response(ErrorCodes.INVALID_INPUT, 'QR code secret is required', status_code=status.HTTP_400_BAD_REQUEST)

    try:
        building = Building.objects.get(qr_code_secret=qr_secret, is_active=True, status__in=['VISIBLE', 'MAINTENANCE'])
        if building.status == 'MAINTENANCE':
            return error_response(ErrorCodes.MAINTENANCE, 'This building is currently under maintenance and cannot be unlocked.', status_code=status.HTTP_400_BAD_REQUEST)
    except Building.DoesNotExist:
        return error_response(ErrorCodes.INVALID_QR, 'Invalid or inactive QR code', status_code=status.HTTP_404_NOT_FOUND)

    if not demo_mode:
        # Normal mode: the QR code only unlocks when the scanner is near the
        # building. Demo Mode skips this whole block so the QR alone unlocks
        # from anywhere, without affecting real progress.
        lat = request.data.get('lat')
        lng = request.data.get('lng')

        if not lat or not lng:
            return error_response(ErrorCodes.LOCATION_REQUIRED, 'GPS location is required to verify the QR code.', status_code=status.HTTP_400_BAD_REQUEST)

        geofence = building.geofences.filter(is_active=True).first()
        if geofence:
            distance = calculate_distance(
                float(lat), float(lng),
                float(geofence.latitude), float(geofence.longitude)
            )
            # Adaptive threshold: geofence radius + 10m buffer, clamped to [25, 50]m.
            # - Small plaza (r=20m)  -> 30m
            # - Standard building (r=30m) -> 40m
            # - Large campus hub (r=45m) -> 50m (capped)
            # - No geofence -> 35m default
            radius = float(geofence.radius_meters or 25)
            threshold = min(50, max(25, radius + 10))
            if distance > threshold:
                return error_response(
                    ErrorCodes.QR_TOO_FAR,
                    f'You must be within {int(threshold)} meters of the building to scan its QR code. '
                    f'You are currently {int(distance)} meters away.',
                    status_code=status.HTTP_400_BAD_REQUEST,
                    details={'building_name': building.name, 'building_id': str(building.id)}
                )

    unlock, created = BuildingUnlock.objects.get_or_create(
        user=request.user,
        building=building,
        is_demo=demo_mode,
        defaults={'source': 'qr'}
    )
    if not created:
        unlock.last_validated_at = timezone.now()
        if unlock.source != 'qr':
            unlock.source = 'qr'
            unlock.save(update_fields=['last_validated_at', 'source'])
        else:
            unlock.save(update_fields=['last_validated_at'])

    # Demo unlocks are temporary and never count toward badges or EXP.
    exp_awarded = 0
    if created and request.user.is_student_role and not demo_mode:
        request.user.gain_exp(DISCOVERY_EXP_REWARD)
        exp_awarded = DISCOVERY_EXP_REWARD

    newly_earned_badges = []
    if created and request.user.is_student_role and not demo_mode:
        from apps.gamification.views import check_and_award_badges
        newly_earned_badges = check_and_award_badges(request.user)

    serializer = BuildingUnlockSerializer(unlock)
    data = serializer.data
    data['newly_earned_badges'] = newly_earned_badges
    data['newly_unlocked'] = created  # True = first unlock, False = already had access
    data['exp_awarded'] = exp_awarded
    data['total_points'] = request.user.exploration_points
    data['demo_mode'] = demo_mode
    return success_response(data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def unlocked_buildings(request):
    user = request.user
    
    if user.is_professional_role:
        buildings = Building.objects.filter(status__in=['VISIBLE', 'MAINTENANCE'])
        unlocks_map = {u.building_id: u for u in BuildingUnlock.effective_for(user)}
        
        buildings_data = []
        for b in buildings:
            serializer = UnlockedBuildingSerializer(b, context={'request': request})
            data = serializer.data
            data['is_unlocked'] = True
            if b.id in unlocks_map:
                unlock = unlocks_map[b.id]
                data['visited'] = True
                data['unlocked_at'] = unlock.unlocked_at
                data['unlock_source'] = unlock.source
            else:
                data['visited'] = False
                data['unlocked_at'] = None
                data['unlock_source'] = 'role_access'
            buildings_data.append(data)
        
        return success_response(buildings_data)
    
    unlocks = BuildingUnlock.effective_for(user).select_related('building').filter(building__status__in=['VISIBLE', 'MAINTENANCE'])
    buildings_data = []
    for unlock in unlocks:
        serializer = UnlockedBuildingSerializer(unlock.building, context={'request': request})
        building_data = serializer.data
        building_data['is_unlocked'] = True
        building_data['visited'] = True
        building_data['unlock_source'] = unlock.source
        building_data['unlocked_at'] = unlock.unlocked_at
        buildings_data.append(building_data)
    
    return success_response(buildings_data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def building_assets(request, id):
    try:
        building = Building.objects.get(id=id)
    except Building.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Building not found', status_code=status.HTTP_404_NOT_FOUND)
        
    if building.status not in ['VISIBLE', 'MAINTENANCE'] and not getattr(request.user, 'is_admin_role', False):
        return error_response(ErrorCodes.NOT_FOUND, 'Building not found', status_code=status.HTTP_404_NOT_FOUND)

    if request.user.is_visitor_role:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'Visitors cannot access heavy assets', status_code=status.HTTP_403_FORBIDDEN)

    if request.user.is_student_role:
        is_unlocked = BuildingUnlock.effective_for(request.user).filter(building=building).exists()
        if not is_unlocked:
            return error_response(ErrorCodes.PERMISSION_DENIED, 'You must unlock this building first', status_code=status.HTTP_403_FORBIDDEN)
            
    assets = BuildingAsset.objects.filter(building=building, is_active=True)
    serializer = BuildingAssetSerializer(assets, many=True, context={'request': request})
    return success_response(serializer.data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def asset_metadata(request, id):
    try:
        asset = BuildingAsset.objects.select_related('building').get(id=id)
    except BuildingAsset.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Asset not found', status_code=status.HTTP_404_NOT_FOUND)

    building = asset.building
    if building.status not in ['VISIBLE', 'MAINTENANCE'] and not getattr(request.user, 'is_admin_role', False):
         return error_response(ErrorCodes.NOT_FOUND, 'Asset not found', status_code=status.HTTP_404_NOT_FOUND)
         
    if request.user.is_visitor_role:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'Visitors cannot access heavy assets', status_code=status.HTTP_403_FORBIDDEN)

    if request.user.is_student_role:
        is_unlocked = BuildingUnlock.effective_for(request.user).filter(building=building).exists()
        if not is_unlocked:
            return error_response(ErrorCodes.PERMISSION_DENIED, 'You must unlock this building first', status_code=status.HTTP_403_FORBIDDEN)

    if not asset.is_active and not request.user.is_admin_role:
        return error_response(ErrorCodes.NOT_FOUND, 'Asset not found', status_code=status.HTTP_404_NOT_FOUND)

    serializer = BuildingAssetSerializer(asset, context={'request': request})
    return success_response(serializer.data)






@api_view(['GET'])
@permission_classes([IsAuthenticated])
def building_quiz(request, id):
    if not SystemSetting.get_settings().enable_trivia:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'Trivia and quizzes are disabled by the administrator.', status_code=status.HTTP_403_FORBIDDEN)

    try:
        building = Building.objects.get(id=id, is_active=True, status__in=['VISIBLE', 'MAINTENANCE'])
    except Building.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Building not found', status_code=status.HTTP_404_NOT_FOUND)
    
    from apps.quizzes.models import UserQuizProgress
    answered_ids = UserQuizProgress.objects.filter(user=request.user, is_correct=True).values_list('question_id', flat=True)
    questions = list(QuizQuestion.objects.filter(building=building, is_active=True).exclude(id__in=answered_ids))
    
    import random
    if len(questions) > 3:
        questions = random.sample(questions, 3)
    
    serializer = QuizQuestionSerializer(questions, many=True)
    return success_response(serializer.data)

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_quiz_answer(request):
    if not SystemSetting.get_settings().enable_trivia:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'Trivia and quizzes are disabled by the administrator.', status_code=status.HTTP_403_FORBIDDEN)

    question_id = request.data.get('question_id')
    selected_option = request.data.get('selected_option')
    
    if not question_id or not selected_option:
        return error_response(ErrorCodes.INVALID_INPUT, 'Missing question_id or selected_option', status_code=status.HTTP_400_BAD_REQUEST)
    
    try:
        question = QuizQuestion.objects.get(id=question_id, is_active=True)
    except QuizQuestion.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Question not found', status_code=status.HTTP_404_NOT_FOUND)
        
    is_correct = (selected_option == question.correct_option)
    exp_awarded = 0
    newly_earned_badges = []
    
    from apps.quizzes.models import UserQuizProgress
    with transaction.atomic():
        progress, created = UserQuizProgress.objects.get_or_create(user=request.user, question=question)
        progress = UserQuizProgress.objects.select_for_update().get(id=progress.id)
        
        if progress.is_correct:
            return success_response({
                'is_correct': True,
                'correct_option': question.correct_option,
                'exp_awarded': 0,
                'newly_earned_badges': [],
                'message': 'You have already completed this trivia question.'
            })
        
        if is_correct:
            progress.is_correct = True
            progress.save(update_fields=['is_correct'])
            user = request.user.__class__.objects.select_for_update().get(id=request.user.id)
            user.exploration_points += question.exp_reward
            user.save(update_fields=['exploration_points'])
            exp_awarded = question.exp_reward
            
            from apps.gamification.views import check_and_award_badges
            newly_earned_badges = check_and_award_badges(user)
        
    return success_response({
        'is_correct': is_correct,
        'correct_option': question.correct_option,
        'exp_awarded': exp_awarded,
        'newly_earned_badges': newly_earned_badges
    })

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def quiz_question_list_create(request):
    if not request.user.is_admin_role:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'Admin access required', status_code=status.HTTP_403_FORBIDDEN)
        
    if request.method == 'GET':
        building_id = request.query_params.get('building_id')
        if building_id:
            questions = QuizQuestion.objects.filter(building_id=building_id).order_by('-created_at')
        else:
            questions = QuizQuestion.objects.all().order_by('-created_at')
        return success_response(QuizQuestionSerializer(questions, many=True).data)
        
    elif request.method == 'POST':
        serializer = QuizQuestionSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return success_response(serializer.data, status_code=status.HTTP_201_CREATED)
        return error_response(ErrorCodes.VALIDATION_ERROR, 'Invalid data', status_code=status.HTTP_400_BAD_REQUEST, details=serializer.errors)

@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def quiz_question_detail(request, pk):
    if not request.user.is_admin_role:
        return error_response(ErrorCodes.PERMISSION_DENIED, 'Admin access required', status_code=status.HTTP_403_FORBIDDEN)
        
    try:
        question = QuizQuestion.objects.get(id=pk)
    except QuizQuestion.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Question not found', status_code=status.HTTP_404_NOT_FOUND)

    if request.method == 'PATCH':
        serializer = QuizQuestionSerializer(question, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return success_response(serializer.data)
        return error_response(ErrorCodes.VALIDATION_ERROR, 'Invalid data', status_code=status.HTTP_400_BAD_REQUEST, details=serializer.errors)
        
    elif request.method == 'DELETE':
        question.delete()
        return success_response({'message': 'Question deleted'})

from django.conf import settings
from datetime import timedelta
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from apps.authentication.permissions import IsAdminRole

@api_view(['GET'])
@permission_classes([IsAdminRole])
def building_archived_list(request):
    archived = Building.all_objects.filter(deleted_at__isnull=False)
    serializer = BuildingSerializer(archived, many=True, context={'request': request})
    return Response({"success": True, "data": serializer.data})

@api_view(['POST'])
@permission_classes([IsAdminRole])
def building_restore(request, pk):
    try:
        building = Building.all_objects.get(pk=pk, deleted_at__isnull=False)
        building.restore()
        return Response({"success": True})
    except Building.DoesNotExist:
        return Response({"error": "Not found"}, status=404)

@api_view(['DELETE'])
@permission_classes([IsAdminRole])
def building_hard_delete(request, pk):
    try:
        building = Building.all_objects.get(pk=pk, deleted_at__isnull=False)
        building.hard_delete()
        return Response({"success": True})
    except Building.DoesNotExist:
        return Response({"error": "Not found"}, status=404)

@api_view(['DELETE'])
@permission_classes([AllowAny])
def cron_cleanup(request):
    secret = request.headers.get('X-Cron-Secret')
    expected = getattr(settings, 'CRON_SECRET_KEY')
    if secret != expected:
        return Response({"error": "Forbidden"}, status=403)
    
    threshold = timezone.now() - timedelta(days=30)
    old_buildings = Building.all_objects.filter(deleted_at__lt=threshold)
    count = old_buildings.count()
    for b in old_buildings:
        b.hard_delete()

    from apps.gamification.models import Quest
    from apps.quizzes.models import TriviaFact
    old_quests = Quest.all_objects.filter(deleted_at__lt=threshold)
    count += old_quests.count()
    for q in old_quests:
        q.hard_delete()

    old_trivias = TriviaFact.all_objects.filter(deleted_at__lt=threshold)
    count += old_trivias.count()
    for t in old_trivias:
        t.hard_delete()
        
    return Response({"success": True, "deleted": count}, status=200)


import os
from .compressor import compress_3d_model, COMPRESSED_MODELS_DIR
from django.core.files import File as DjangoFile

@api_view(['POST'])
@permission_classes([IsAdminRole])
def compress_model_view(request):
    """
    Accepts a 3D model file (.glb / .gltf) and compression parameters.
    Executes multi-stage optimization and returns before/after analytics.
    """
    file_obj = request.FILES.get('file') or request.FILES.get('model_file')
    if not file_obj:
        return error_response(ErrorCodes.VALIDATION_ERROR, 'No 3D model file uploaded', status_code=status.HTTP_400_BAD_REQUEST)
        
    raw_simplify = request.data.get('simplify_ratio')
    simplify_ratio = float(raw_simplify) if raw_simplify not in [None, ''] else 0.5

    raw_texture = request.data.get('max_texture_size')
    max_texture_size = int(raw_texture) if raw_texture not in [None, '', '0', 'null'] else 1024

    def parse_bool(val, default=True):
        if val is None:
            return default
        if isinstance(val, bool):
            return val
        return str(val).lower() in ['true', '1', 'yes']

    options = {
        'preset': request.data.get('preset', 'balanced'),
        'simplify_ratio': simplify_ratio,
        'max_texture_size': max_texture_size,
        'use_draco': parse_bool(request.data.get('use_draco'), False),
        'force_double_sided': parse_bool(request.data.get('force_double_sided'), True),
        'force_opaque': parse_bool(request.data.get('force_opaque'), True),
    }
    
    try:
        result = compress_3d_model(file_obj, options=options)
        return success_response(result)
    except Exception as e:
        import traceback
        traceback.print_exc()
        return error_response(ErrorCodes.INTERNAL_ERROR, f"3D Model Compression failed: {str(e)}", status_code=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(['POST'])
@permission_classes([IsAdminRole])
def assign_compressed_model(request, id):
    """
    Directly assigns an already compressed model from the compressor session
    to an existing building facility.
    """
    try:
        building = Building.objects.get(id=id)
    except Building.DoesNotExist:
        return error_response(ErrorCodes.NOT_FOUND, 'Building not found', status_code=status.HTTP_404_NOT_FOUND)
        
    output_filename = request.data.get('output_filename')
    if not output_filename:
        return error_response(ErrorCodes.VALIDATION_ERROR, 'output_filename is required', status_code=status.HTTP_400_BAD_REQUEST)
        
    safe_filename = os.path.basename(output_filename)
    file_path = os.path.join(COMPRESSED_MODELS_DIR, safe_filename)
    
    if not os.path.exists(file_path):
        return error_response(ErrorCodes.NOT_FOUND, 'Compressed model file expired or not found', status_code=status.HTTP_404_NOT_FOUND)
        
    with open(file_path, 'rb') as f:
        django_file = DjangoFile(f, name=safe_filename)
        building.model_file.save(safe_filename, django_file, save=False)
        building.model_active = True
        building.model_file_size = os.path.getsize(file_path)
        building.save()
        
    serializer = BuildingSerializer(building, context={'request': request})
    return success_response({
        'message': f'Model successfully assigned to {building.name}',
        'building': serializer.data
    })


@api_view(['GET'])
@permission_classes([AllowAny])
def serve_compressed_model(request, filename):
    """
    Serves temporary compressed models for 3D preview and direct browser download
    with proper GLTF binary MIME type and attachment headers.
    """
    safe_filename = os.path.basename(filename)
    file_path = os.path.join(COMPRESSED_MODELS_DIR, safe_filename)
    
    if not os.path.exists(file_path):
        raise Http404("Compressed model file not found or expired")
        
    as_attachment = request.GET.get('download', 'false').lower() in ['true', '1', 'yes']
    response = FileResponse(
        open(file_path, 'rb'),
        content_type='model/gltf-binary',
        as_attachment=as_attachment,
        filename=safe_filename
    )
    response["Access-Control-Allow-Origin"] = "*"
    return response

