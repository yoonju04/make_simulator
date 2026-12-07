export type ComponentId =
  | 'body_shell'
  | 'cabin_interior'
  | 'battery_pack'
  | 'quad_motors'
  | 'inverters_bms'
  | 'hv_thermal'
  | 'chassis_frame'
  | 'suspension_steering'
  | 'wheels_brakes'
  | 'adas_lidar';

export type SimMode = 'studio' | 'carla';
export type DriveMode = 'autopilot' | 'manual';
export type CameraPreset = 'orbit' | 'chase' | 'chassis' | 'lidar' | 'cockpit';
export type TimeOfDay = 'day' | 'dusk';

export interface SimTelemetry {
  speedKmh: number;
  powerKw: number; // positive = discharge, negative = regen
  batterySoc: number; // %
  batteryVoltage: number; // V
  batteryCurrent: number; // A
  batteryTempC: number;
  inverterTempC: number;
  motorTempC: number;
  motorRpm: number;
  steeringDeg: number;
  throttle: number; // 0..1
  brake: number; // 0..1
  regenActive: boolean;
  wheelTorques: [number, number, number, number]; // FL, FR, RL, RR in Nm
  suspensionTravelMm: [number, number, number, number]; // FL, FR, RL, RR
  detectedObjects: number;
  nearestObstacleM: number | null;
  lidarPointsPerSec: number;
  lapProgressPct: number;
  pitchDeg: number;
  rollDeg: number;
}

export interface EvComponentSpec {
  id: ComponentId;
  code: string;
  nameKo: string;
  nameEn: string;
  category: string;
  accentHex: string;
  explodeOffset: [number, number, number];
  explodeOrder: number; // 0..1 stagger order during animated cutaway sequence
  summary: string;
  engineeringDetails: string[];
  specs: { label: string; value: string }[];
  relatedIds: ComponentId[];
  getLiveMetrics: (t: SimTelemetry) => { label: string; value: string }[];
}

export const EV_COMPONENTS: EvComponentSpec[] = [
  {
    id: 'adas_lidar',
    code: '01',
    nameKo: 'CARLA ADAS & 64채널 LiDAR 리그',
    nameEn: 'Perception Sensor Suite',
    category: '자율주행 인지',
    accentHex: '#38BDF8',
    explodeOffset: [0, 2.35, 0.15],
    explodeOrder: 0.0,
    summary:
      '루프 회전형 64채널 LiDAR, 전면 스테레오 비전 카메라, 코너 mmWave 레이더로 구성되어 CARLA 주행 환경의 차량·차선·장애물을 실시간 3D 포인트클라우드로 인지합니다.',
    engineeringDetails: [
      '루프 LiDAR 터릿이 360° 레이저 펄스를 송수신해 주변 NPC 차량과 도로 경계를 실시간 거리 맵으로 변환합니다.',
      '전면 77GHz 레이더와 스테레오 카메라는 전방 차량과의 상대 속도를 계산하여 자율주행 감속 제어를 트리거합니다.',
      'CARLA 주행 모드에서 포인트클라우드 및 3D 바운딩박스 오버레이로 인지 결과를 즉시 검증할 수 있습니다.',
    ],
    specs: [
      { label: 'LiDAR 채널', value: '64-Ch / 360° FOV' },
      { label: '유효 탐지 거리', value: '120 m (레이더 200 m)' },
      { label: '카메라 구성', value: '11 Cameras + Stereo' },
      { label: '연산 플랫폼', value: 'Dual Autonomous ECU' },
    ],
    relatedIds: ['body_shell', 'inverters_bms', 'suspension_steering'],
    getLiveMetrics: (t) => [
      { label: '포인트 레이트', value: `${(t.lidarPointsPerSec / 1000).toFixed(0)}k pts/s` },
      { label: '탐지 객체', value: `${t.detectedObjects} 개` },
      {
        label: '최근접 장애물',
        value: t.nearestObstacleM !== null ? `${t.nearestObstacleM.toFixed(1)} m` : '없음',
      },
    ],
  },
  {
    id: 'body_shell',
    code: '02',
    nameKo: '알루미늄-스틸 하이브리드 차체 & 글라스 루프',
    nameEn: 'Body-in-White & Aero Shell',
    category: '외장 구조',
    accentHex: '#4ADE80',
    explodeOffset: [0, 1.65, 0],
    explodeOrder: 0.08,
    summary:
      'Rivian R1T 특유의 풀-와이드 LED 라이트바와 스타디움 헤드램프, 개방형 리어 베드, 파노라믹 UV 글라스 루프를 결합한 고강성 알루미늄/UHSS 차체 쉘입니다.',
    engineeringDetails: [
      '공기저항계수 Cd 0.30을 달성하기 위해 전면 에어커튼, 플러시 도어 핸들, 하부 평면 언더트레이를 적용했습니다.',
      '단면 절단(Section Cut) 또는 X-Ray 투명도 슬라이더를 통해 주행 중에도 외장 패널 내부의 구동계를 실시간으로 투시할 수 있습니다.',
    ],
    specs: [
      { label: '전장 × 전폭 × 전고', value: '5,514 × 2,078 × 1,986 mm' },
      { label: '공기저항계수', value: 'Cd 0.30' },
      { label: '재질 구성', value: '6000계 알루미늄 + UHSS' },
      { label: '공차중량', value: '3,242 kg' },
    ],
    relatedIds: ['cabin_interior', 'chassis_frame', 'adas_lidar'],
    getLiveMetrics: (t) => [
      { label: '현재 주행 속도', value: `${t.speedKmh.toFixed(1)} km/h` },
      { label: '피치 / 롤 각도', value: `${t.pitchDeg.toFixed(1)}° / ${t.rollDeg.toFixed(1)}°` },
      { label: '공력 항력 추정', value: `${((t.speedKmh / 3.6) ** 2 * 0.41).toFixed(0)} N` },
    ],
  },
  {
    id: 'cabin_interior',
    code: '03',
    nameKo: '실내 캐빈 & 듀얼 디스플레이 콕핏',
    nameEn: 'Cabin & Gear Tunnel Bulkhead',
    category: '인테리어',
    accentHex: '#D4A373',
    explodeOffset: [0, 0.92, -0.15],
    explodeOrder: 0.18,
    summary:
      '평평한 스케이트보드 플로어 위에 배치된 5인승 캐빈, 15.6인치 센터 인포테인먼트 디스플레이, 스티어링 휠 어셈블리 및 R1T 고유 기어 터널 격벽 구조입니다.',
    engineeringDetails: [
      '내연기관의 변속기 터널이 없어 실내 바닥이 완전히 평탄하며 무게중심이 차체 하단으로 집중됩니다.',
      '주행 시 스티어링 휠이 조향각과 1:1로 연동 회전하며 조향 계통의 동적 움직임을 직관적으로 확인할 수 있습니다.',
    ],
    specs: [
      { label: '디스플레이', value: '12.3" 클러스터 + 15.6" 센터' },
      { label: '시트 레이아웃', value: '5인승 플랫 플로어' },
      { label: '기어 터널 용량', value: '330 L (관통형)' },
      { label: '전면 트렁크(Frunk)', value: '311 L' },
    ],
    relatedIds: ['body_shell', 'battery_pack', 'suspension_steering'],
    getLiveMetrics: (t) => [
      { label: '스티어링 휠 각도', value: `${(t.steeringDeg * 14).toFixed(0)}°` },
      { label: '가속 페달 입력', value: `${Math.round(t.throttle * 100)} %` },
      { label: '브레이크 입력', value: `${Math.round(t.brake * 100)} %` },
    ],
  },
  {
    id: 'hv_thermal',
    code: '04',
    nameKo: '고전압 400V 하네스 & 히트펌프 열관리 루프',
    nameEn: 'HV Busbars & Thermal Loop',
    category: '전력·열관리',
    accentHex: '#F97316',
    explodeOffset: [0, 0.55, 0.72],
    explodeOrder: 0.28,
    summary:
      '배터리 팩에서 전·후방 SiC 인버터로 직류 고전압을 전달하는 오렌지 HV 케이블과, 배터리·모터·인버터의 폐열을 통합 순환시키는 전면 라디에이터 및 냉각 루프입니다.',
    engineeringDetails: [
      '가속(방전) 시 배터리에서 모터 방향으로 오렌지색 전력 펄스가, 회생제동(충전) 시 모터에서 배터리 방향으로 에메랄드색 역류 에너지 흐름이 실시간 시각화됩니다.',
      '글리콜 냉각수 회로는 4개의 구동 모터와 배터리 콜드플레이트를 하나의 열교환 매니폴드로 연결합니다.',
    ],
    specs: [
      { label: '정격 시스템 전압', value: '400 V DC (최대 450 V)' },
      { label: '피크 전류 용량', value: '1,600 A 연속 / 2,000 A 피크' },
      { label: '냉각 매체', value: '50:50 에틸렌글리콜 수랭' },
      { label: '열관리 방식', value: '멀티밸브 히트펌프 통합형' },
    ],
    relatedIds: ['battery_pack', 'inverters_bms', 'quad_motors'],
    getLiveMetrics: (t) => [
      {
        label: '전력 흐름 방향',
        value: t.regenActive ? '회생 충전 (Regen)' : t.powerKw > 2 ? '구동 방전 (Drive)' : '대기 (Idle)',
      },
      { label: '순간 출력', value: `${t.powerKw >= 0 ? '+' : ''}${t.powerKw.toFixed(1)} kW` },
      { label: '배터리 전류', value: `${t.batteryCurrent.toFixed(0)} A` },
    ],
  },
  {
    id: 'inverters_bms',
    code: '05',
    nameKo: '듀얼 SiC 인버터 & BMS 정션 박스',
    nameEn: 'Dual SiC Inverters & BMS',
    category: '전력변환',
    accentHex: '#EAB308',
    explodeOffset: [0, 0.42, -0.45],
    explodeOrder: 0.38,
    summary:
      '배터리 팩의 400V 직류(DC) 전력을 4개의 모터가 필요로 하는 3상 교류(AC)로 고속 스위칭 변환하는 실리콘카바이드(SiC) 듀얼 인버터와 셀 밸런싱·차단을 담당하는 BMS입니다.',
    engineeringDetails: [
      '실리콘카바이드(SiC) MOSFET을 사용하여 기존 IGBT 대비 스위칭 손실을 줄이고 고출력 주행 효율을 극대화합니다.',
      '급가속과 회생제동 시 인버터 방열판의 실시간 열 부하(°C)가 시뮬레이션되어 컬러 변화로 표현됩니다.',
    ],
    specs: [
      { label: '반도체 소자', value: 'SiC MOSFET (전/후 듀얼)' },
      { label: '최대 변환 효율', value: '98.5 %' },
      { label: '안전 차단 장치', value: 'Pyro-Fuse + 듀얼 컨택터' },
      { label: '제어 주파수', value: '20 kHz FOC 벡터 제어' },
    ],
    relatedIds: ['battery_pack', 'quad_motors', 'hv_thermal'],
    getLiveMetrics: (t) => [
      { label: '인버터 온도', value: `${t.inverterTempC.toFixed(1)} °C` },
      { label: 'DC 링크 전압', value: `${t.batteryVoltage.toFixed(1)} V` },
      { label: '변환 부하', value: `${Math.abs(t.powerKw).toFixed(1)} kW` },
    ],
  },
  {
    id: 'quad_motors',
    code: '06',
    nameKo: '쿼드 모터 독립 구동 유닛 (4× Enduro)',
    nameEn: 'Quad-Motor Drive Units',
    category: '파워트레인',
    accentHex: '#F59E0B',
    explodeOffset: [0, -0.18, 0.55],
    explodeOrder: 0.48,
    summary:
      '전륜 2개, 후륜 2개 총 4개의 독립 전기모터와 유성 감속기어, CV 하프샤프트로 구성되어 각 바퀴에 밀리초 단위로 독립 토크 벡터링을 수행합니다.',
    engineeringDetails: [
      '코너링 시 바깥쪽 바퀴에 더 큰 토크를, 안쪽 바퀴에 회생 제동 토크를 인가해 기계식 디퍼렌셜 없이도 예리한 선회 성능을 구현합니다.',
      '주행 중 4개 바퀴 위 실시간 토크 벡터 화살표와 모터 로터 회전을 통해 좌·우 토크 분배 차이를 직접 관찰할 수 있습니다.',
    ],
    specs: [
      { label: '합산 최고출력', value: '835 hp (623 kW)' },
      { label: '합산 최대토크', value: '1,231 Nm (908 lb-ft)' },
      { label: '모터 구성', value: '전륜 2 × 207 hp + 후륜 2 × 210 hp' },
      { label: '감속비', value: '12.6 : 1 단일 유성 기어' },
    ],
    relatedIds: ['inverters_bms', 'wheels_brakes', 'suspension_steering'],
    getLiveMetrics: (t) => [
      { label: '모터 회전수', value: `${Math.round(t.motorRpm).toLocaleString()} RPM` },
      {
        label: '전륜 토크 (L/R)',
        value: `${Math.round(t.wheelTorques[0])} / ${Math.round(t.wheelTorques[1])} Nm`,
      },
      {
        label: '후륜 토크 (L/R)',
        value: `${Math.round(t.wheelTorques[2])} / ${Math.round(t.wheelTorques[3])} Nm`,
      },
    ],
  },
  {
    id: 'battery_pack',
    code: '07',
    nameKo: '135 kWh 라지 팩 스케이트보드 배터리',
    nameEn: '135 kWh Structural Battery Pack',
    category: '에너지 저장',
    accentHex: '#10B981',
    explodeOffset: [0, -0.82, 0],
    explodeOrder: 0.58,
    summary:
      '7,776개의 2170 원통형 리튬이온 셀을 9개 모듈·2층 구조로 패키징하고, 양면 냉각 콜드플레이트와 하부 티타늄-알루미늄 방호 스키드플레이트로 감싼 구조용 배터리 팩입니다.',
    engineeringDetails: [
      '배터리 외함 자체가 차체 비틀림 강성에 기여하는 스케이트보드 핵심 구조체 역할을 수행합니다.',
      '폭발(분해) 모드에서 배터리 팩이 차체 하부로 분리되며 9개 모듈 베이 및 원통형 셀 어레이 구조를 정밀하게 살펴볼 수 있습니다.',
    ],
    specs: [
      { label: '총 에너지 용량', value: '135 kWh (Large Pack)' },
      { label: '셀 규격 / 수량', value: '2170 원통형 × 7,776 cells' },
      { label: '모듈 구조', value: '9 Modules (2-Tier Stacked)' },
      { label: '팩 중량', value: '796 kg' },
    ],
    relatedIds: ['chassis_frame', 'inverters_bms', 'hv_thermal'],
    getLiveMetrics: (t) => [
      { label: '충전 상태 (SoC)', value: `${t.batterySoc.toFixed(1)} %` },
      { label: '팩 전압 / 온도', value: `${t.batteryVoltage.toFixed(0)} V / ${t.batteryTempC.toFixed(1)} °C` },
      { label: '실시간 충방전', value: `${t.powerKw >= 0 ? '-' : '+'}${Math.abs(t.powerKw).toFixed(1)} kW` },
    ],
  },
  {
    id: 'chassis_frame',
    code: '08',
    nameKo: '스케이트보드 래더 프레임 & 캐스트 서브프레임',
    nameEn: 'Skateboard Structural Chassis',
    category: '섀시 골격',
    accentHex: '#94A3B8',
    explodeOffset: [0, -0.35, 0],
    explodeOrder: 0.68,
    summary:
      '전·후방 고압 주조 알루미늄 서브프레임과 하이드로포밍 고장력 강철 사이드 레일, 전면 충돌 에너지 흡수 크래시 캔으로 이루어진 Rivian 전용 스케이트보드 플랫폼입니다.',
    engineeringDetails: [
      '배터리 팩 측면에 두꺼운 압출 알루미늄 사이드 실을 배치해 측면 충돌 시 셀 변형을 원천 차단합니다.',
      '모든 파워트레인, 서스펜션, 배터리 마운트가 이 단일 스케이트보드 프레임에 정밀 볼팅 체결됩니다.',
    ],
    specs: [
      { label: '휠베이스', value: '3,450 mm' },
      { label: '전·후 서브프레임', value: '고압 다이캐스트 알루미늄' },
      { label: '배터리 측면 보호', value: '다중 챔버 압출 알루미늄' },
      { label: '최대 견인 하중', value: '4,990 kg (11,000 lb)' },
    ],
    relatedIds: ['battery_pack', 'body_shell', 'suspension_steering'],
    getLiveMetrics: (t) => [
      { label: '차체 피치(Pitch)', value: `${t.pitchDeg.toFixed(2)}°` },
      { label: '차체 롤(Roll)', value: `${t.rollDeg.toFixed(2)}°` },
      { label: '트랙 진행률', value: `${t.lapProgressPct.toFixed(0)} %` },
    ],
  },
  {
    id: 'suspension_steering',
    code: '09',
    nameKo: '유압 롤 제어 에어 서스펜션 & 조향 랙',
    nameEn: 'Air Suspension & Steering Rack',
    category: '서스펜션·조향',
    accentHex: '#60A5FA',
    explodeOffset: [0, -0.45, -0.62],
    explodeOrder: 0.78,
    summary:
      '전륜 더블 위시본·후륜 멀티링크 에어 스프링 스트럿과 유압식 안티롤 제어(Kinetic Hydraulic Roll Control), 전동식 랙앤피니언 조향 시스템입니다.',
    engineeringDetails: [
      '기계식 스태빌라이저 바 대신 유압으로 좌·우 댐퍼를 교차 연결해 온로드 롤링 억제와 오프로드 아티큘레이션을 동시에 확보합니다.',
      'CARLA 테스트 트랙의 과속방지턱 통과 및 선회 시 4개 코너 스트럿의 압축 스트로크(mm)와 타이로드 조향 움직임을 실시간 관찰할 수 있습니다.',
    ],
    specs: [
      { label: '전/후 형식', value: '더블 위시본 / 멀티링크' },
      { label: '차고 조절 범위', value: '200 ~ 378 mm (에어스프링)' },
      { label: '롤 제어', value: '전기-유압 교차 링크 댐퍼' },
      { label: '조향 기구', value: '듀얼 피니언 EPS (전동식)' },
    ],
    relatedIds: ['wheels_brakes', 'chassis_frame', 'quad_motors'],
    getLiveMetrics: (t) => [
      { label: '전륜 조향각', value: `${t.steeringDeg.toFixed(1)}°` },
      {
        label: '전륜 스트로크 (L/R)',
        value: `${t.suspensionTravelMm[0].toFixed(0)} / ${t.suspensionTravelMm[1].toFixed(0)} mm`,
      },
      {
        label: '후륜 스트로크 (L/R)',
        value: `${t.suspensionTravelMm[2].toFixed(0)} / ${t.suspensionTravelMm[3].toFixed(0)} mm`,
      },
    ],
  },
  {
    id: 'wheels_brakes',
    code: '10',
    nameKo: '21" 에어로 휠 & 6피스톤 Brembo 제동 어셈블리',
    nameEn: 'Aero Wheels & Disc Brakes',
    category: '휠·제동',
    accentHex: '#FACC15',
    explodeOffset: [1.18, -0.1, 0], // Applied radially outward per wheel (±X)
    explodeOrder: 0.88,
    summary:
      '공력 효율을 높인 21인치 터빈 에어로 휠, 396mm 벤틸레이티드 디스크 로터, 그리고 Rivian 시그니처 컴퍼스 옐로우 6피스톤 모노블록 브레이크 캘리퍼 어셈블리입니다.',
    engineeringDetails: [
      '일상 감속의 85% 이상을 쿼드 모터 회생제동이 담당하며, 급제동 시 6피스톤 유압 브레이크가 협조 제동(Blending)을 수행합니다.',
      '분해 시 좌·우 바퀴가 차축 외측(±X)으로 방사형 전개되어 디스크 로터와 옐로우 캘리퍼 내부 구조를 명확히 보여줍니다.',
    ],
    specs: [
      { label: '휠 / 타이어', value: '21" Aero · 275/55R21' },
      { label: '전륜 브레이크', value: '396 mm 벤틸레이티드 · 6P' },
      { label: '후륜 브레이크', value: '365 mm 벤틸레이티드 · 4P' },
      { label: '회생제동 비중', value: '최대 0.35 g 원페달 드라이빙' },
    ],
    relatedIds: ['suspension_steering', 'quad_motors', 'chassis_frame'],
    getLiveMetrics: (t) => [
      { label: '휠 회전 속도', value: `${Math.round((t.speedKmh / 3.6 / 0.415) * (60 / (2 * Math.PI)))} RPM` },
      { label: '마찰 제동 부하', value: `${Math.round(t.brake * 100)} %` },
      { label: '회생 협조 상태', value: t.regenActive ? '회생 활성' : '대기' },
    ],
  },
];

export const COMPONENT_BY_ID: Record<ComponentId, EvComponentSpec> = EV_COMPONENTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ComponentId, EvComponentSpec>,
);

export const INITIAL_TELEMETRY: SimTelemetry = {
  speedKmh: 0,
  powerKw: 0,
  batterySoc: 86.4,
  batteryVoltage: 404.2,
  batteryCurrent: 0,
  batteryTempC: 27.4,
  inverterTempC: 31.2,
  motorTempC: 34.0,
  motorRpm: 0,
  steeringDeg: 0,
  throttle: 0,
  brake: 0,
  regenActive: false,
  wheelTorques: [0, 0, 0, 0],
  suspensionTravelMm: [0, 0, 0, 0],
  detectedObjects: 0,
  nearestObstacleM: null,
  lidarPointsPerSec: 1280000,
  lapProgressPct: 0,
  pitchDeg: 0,
  rollDeg: 0,
};
