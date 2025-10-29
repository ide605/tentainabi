import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getCelestialObjects } from './services/geminiService';
import type { CelestialObject, GeolocationState, OrientationState, StarShape } from './types';

const UPDATE_INTERVAL_MS = 3000;
const HEADING_CHANGE_THRESHOLD_DEG = 5;
const GYRO_SENSITIVITY = 1.5; // ジャイロスコープ感度

// --- ヘルパー関数 ---
function getHeadingDiff(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2);
  return Math.min(diff, 360 - diff);
}

// --- App.tsx内で定義されたサブコンポーネント ---

const LoadingSpinner: React.FC = () => (
  <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50 z-50">
    <div className="w-16 h-16 border-4 border-cyan-400 border-t-transparent rounded-full animate-spin"></div>
    <p className="ml-4 text-lg text-cyan-200">星を特定中...</p>
  </div>
);

const StarIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
  </svg>
);

const CrossIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="6" x2="12" y2="18"></line>
    <line x1="6" y1="12" x2="18" y2="12"></line>
  </svg>
);

interface CelestialObjectViewProps {
  obj: CelestialObject;
  shape: StarShape;
}

const CelestialObjectView: React.FC<CelestialObjectViewProps> = ({ obj, shape }) => {
  const isStar = obj.type === 'star';
  const style: React.CSSProperties = {
    left: `${obj.x * 100}%`,
    top: `${obj.y * 100}%`,
    transform: 'translate(-50%, -50%)',
    textShadow: '0 0 8px rgba(173, 216, 230, 0.9)',
  };

  const renderStarShape = () => {
    const starClass = "w-3 h-3 text-white mb-1 drop-shadow-[0_0_5px_rgba(255,255,255,0.8)]";
    switch (shape) {
      case 'cross':
        return <CrossIcon className={starClass} />;
      case 'star':
        return <StarIcon className={starClass} />;
      case 'circle':
      default:
        return <div className="w-2 h-2 bg-white rounded-full mb-1 shadow-[0_0_8px_2px_rgba(255,255,255,0.7)]"></div>;
    }
  };

  return (
    <div style={style} className="absolute flex items-center flex-col transition-all duration-1000 ease-out">
      {isStar && renderStarShape()}
      <p className={`font-medium ${isStar ? 'text-sm text-gray-200' : 'text-lg text-cyan-300 tracking-wider'}`}>
        {obj.name}
      </p>
    </div>
  );
};

// --- メインのAppコンポーネント ---

export default function App() {
  const [isStarted, setIsStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  
  const [location, setLocation] = useState<GeolocationState | null>(null);
  const [orientation, setOrientation] = useState<OrientationState | null>(null);
  const [celestialObjects, setCelestialObjects] = useState<CelestialObject[]>([]);
  const [starShape, setStarShape] = useState<StarShape>('circle');
  const [skyOffset, setSkyOffset] = useState({ x: 0, y: 0 });

  const videoRef = useRef<HTMLVideoElement>(null);
  const lastUpdateTime = useRef<number>(0);
  const lastFetchHeading = useRef<number | null>(null);
  const lastFetchOrientation = useRef<OrientationState | null>(null);
  const isLoadingRef = useRef(false);

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  const fetchSkyData = useCallback(async (currentLocation: GeolocationState, currentOrientation: OrientationState) => {
    if (isLoadingRef.current) return;

    setIsLoading(true);
    setError(null);
    lastFetchOrientation.current = currentOrientation; // API呼び出し時の向きを保存
    setSkyOffset({ x: 0, y: 0 }); // ジャイロのオフセットをリセット

    try {
      const data = await getCelestialObjects(currentLocation, currentOrientation);
      setCelestialObjects(data);
    } catch (e) {
      if (e instanceof Error) {
        setError(e.message);
      } else {
        setError('不明なエラーが発生しました。');
      }
      setCelestialObjects([]); // エラー時に以前のデータをクリア
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleOrientation = useCallback((event: DeviceOrientationEvent) => {
    const { alpha, beta, gamma } = event;
    const newOrientation = { alpha, beta, gamma };
    setOrientation(newOrientation);

    // API呼び出しロジック
    const now = Date.now();
    if (location && alpha && now - lastUpdateTime.current > UPDATE_INTERVAL_MS) {
      if (lastFetchHeading.current === null || getHeadingDiff(alpha, lastFetchHeading.current) > HEADING_CHANGE_THRESHOLD_DEG) {
        lastUpdateTime.current = now;
        lastFetchHeading.current = alpha;
        fetchSkyData(location, newOrientation);
      }
    }

    // ジャイロスコープによるリアルタイムな動き
    if (lastFetchOrientation.current && lastFetchOrientation.current.alpha !== null && lastFetchOrientation.current.beta !== null && alpha !== null && beta !== null) {
      const baseAlpha = lastFetchOrientation.current.alpha;
      const baseBeta = lastFetchOrientation.current.beta;
      
      let deltaAlpha = alpha - baseAlpha;
      if (deltaAlpha > 180) deltaAlpha -= 360;
      if (deltaAlpha < -180) deltaAlpha += 360;

      const deltaBeta = beta - baseBeta;

      setSkyOffset({
        x: -deltaAlpha * GYRO_SENSITIVITY,
        y: deltaBeta * GYRO_SENSITIVITY,
      });
    }
  }, [location, fetchSkyData]);


  const startExperience = useCallback(async () => {
    setIsStarted(true);
    setError(null);

    if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
      try {
        const permissionState = await (DeviceOrientationEvent as any).requestPermission();
        if (permissionState !== 'granted') {
          setError('星を見つけるには、デバイスの向きの許可が必要です。');
          return;
        }
      } catch (err) {
        setError('デバイスの向きの許可リクエストに失敗しました。');
        return;
      }
    }
    window.addEventListener('deviceorientation', handleOrientation);

    if (!navigator.geolocation) {
      setError('お使いのブラウザは位置情報をサポートしていません。');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      () => {
        setError('位置情報の取得に失敗しました。位置情報サービスを有効にしてください。');
      }
    );

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('お使いのデバイスではカメラが利用できません。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      setError('カメラへのアクセスに失敗しました。許可を与えてください。');
    }
  }, [handleOrientation]);

  useEffect(() => {
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [handleOrientation]);
  
  const skyStyle: React.CSSProperties = {
    transform: `translate(${skyOffset.x}%, ${skyOffset.y}%)`,
    transition: 'transform 0.2s linear',
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-black">
      {!isStarted ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-4 text-center bg-gray-900">
          <h1 className="text-4xl md:text-6xl font-bold text-cyan-300" style={{textShadow: '0 0 10px rgba(0, 255, 255, 0.5)'}}>天体ナビゲーター</h1>
          <p className="mt-4 max-w-lg text-lg text-gray-300">スマホを空にかざして、宇宙の神秘を発見しましょう。カメラ、位置情報、モーションセンサーへのアクセス許可が必要です。</p>
          
          <div className="mt-8 p-4 border border-cyan-700 rounded-lg max-w-md w-full bg-gray-800/50">
            <h2 className="text-xl font-semibold text-cyan-400 mb-3">使い方</h2>
            <ul className="text-left text-gray-300 space-y-2 list-inside">
              <li><span className="font-bold text-cyan-300">1.</span> 「観測を開始」ボタンをタップします。</li>
              <li><span className="font-bold text-cyan-300">2.</span> プロンプトが表示されたら、カメラなどの権限を許可します。</li>
              <li><span className="font-bold text-cyan-300">3.</span> スマホを夜空に向けると、星座や星の名前が表示されます。</li>
              <li><span className="font-bold text-cyan-300">4.</span> スマホをゆっくり動かして、夜空を探索しましょう。</li>
            </ul>
          </div>

          <button
            onClick={startExperience}
            className="mt-8 px-8 py-4 bg-cyan-500 text-gray-900 font-bold text-xl rounded-full shadow-lg shadow-cyan-500/50 hover:bg-cyan-400 transition-all transform hover:scale-105"
          >
            観測を開始
          </button>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="absolute top-0 left-0 w-full h-full object-cover z-0"
          ></video>
          <div className="absolute inset-0 z-10 bg-black bg-opacity-60 backdrop-blur-sm"></div>
          <div className="absolute inset-0 z-10" style={{background: 'radial-gradient(circle, transparent 50%, rgba(0,0,20,0.8) 100%)'}}></div>

          <div className="relative z-20 w-full h-full" style={skyStyle}>
            {isLoading && celestialObjects.length === 0 && <LoadingSpinner />}
            
            {error && (
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-red-900/80 p-6 rounded-lg shadow-2xl text-center">
                <h3 className="text-xl font-bold text-red-200 mb-2">エラーが発生しました</h3>
                <p className="text-red-300">{error}</p>
                 <button onClick={startExperience} className="mt-4 px-4 py-2 bg-red-600 rounded-md hover:bg-red-500 transition-colors">再試行</button>
              </div>
            )}

            {!error && celestialObjects.map((obj, index) => (
              <CelestialObjectView key={`${obj.name}-${index}`} obj={obj} shape={starShape} />
            ))}
          </div>

          <div className="absolute bottom-4 left-4 z-30 bg-black/50 p-2 rounded-md text-xs text-gray-400 font-mono">
            <p>方角: {orientation?.alpha?.toFixed(1) ?? 'N/A'}&deg;</p>
            <p>ピッチ: {orientation?.beta?.toFixed(1) ?? 'N/A'}&deg;</p>
            <p>緯度/経度: {location ? `${location.latitude.toFixed(2)}, ${location.longitude.toFixed(2)}` : 'N/A'}</p>
            {isLoading && <p className="text-cyan-400">更新中...</p>}
          </div>
          
          <div className="absolute bottom-4 right-4 z-30 flex items-center space-x-2 bg-black/50 p-2 rounded-lg">
            <button onClick={() => setStarShape('circle')} title="円" className={`p-2 rounded-full transition-colors ${starShape === 'circle' ? 'bg-cyan-500' : 'bg-gray-700 hover:bg-gray-600'}`}>
              <div className="w-5 h-5 flex items-center justify-center"><div className="w-3 h-3 bg-white rounded-full"></div></div>
            </button>
            <button onClick={() => setStarShape('cross')} title="十字" className={`p-2 rounded-full transition-colors ${starShape === 'cross' ? 'bg-cyan-500' : 'bg-gray-700 hover:bg-gray-600'}`}>
              <CrossIcon className="w-5 h-5 text-white" />
            </button>
            <button onClick={() => setStarShape('star')} title="星" className={`p-2 rounded-full transition-colors ${starShape === 'star' ? 'bg-cyan-500' : 'bg-gray-700 hover:bg-gray-600'}`}>
              <StarIcon className="w-5 h-5 text-white" />
            </button>
          </div>
        </>
      )}
    </main>
  );
}