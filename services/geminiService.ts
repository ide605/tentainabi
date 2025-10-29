import { GoogleGenAI, Type } from "@google/genai";
import type { CelestialObject, GeolocationState, OrientationState } from '../types';

const API_KEY = process.env.API_KEY;

if (!API_KEY) {
  throw new Error("APIキーが見つかりません。API_KEY環境変数を設定してください。");
}

const ai = new GoogleGenAI({ apiKey: API_KEY });

const celestialObjectSchema = {
  type: Type.OBJECT,
  properties: {
    name: {
      type: Type.STRING,
      description: '天体の一般名（例：「オリオン座」、「シリウス」）。',
    },
    type: {
      type: Type.STRING,
      enum: ['star', 'constellation'],
      description: '天体の種類。',
    },
    x: {
      type: Type.NUMBER,
      description:
        "ユーザーの視野内で、画面上のオブジェクトのおおよその水平位置。0.0（左端）から1.0（右端）まで。",
    },
    y: {
      type: Type.NUMBER,
      description:
        "ユーザーの視野内で、画面上のオブジェクトのおおよその垂直位置。0.0（上端）から1.0（下端）まで。",
    },
  },
  required: ['name', 'type', 'x', 'y'],
};

export const getCelestialObjects = async (
  location: GeolocationState,
  orientation: OrientationState
): Promise<CelestialObject[]> => {
  const { latitude, longitude } = location;
  const { alpha: heading, beta: pitch } = orientation;

  if (heading === null || pitch === null) {
    return [];
  }

  const prompt = `あなたはリアルタイムの星空マップAPIとして機能する天文学の専門家です。ユーザーの位置情報（緯度: ${latitude}, 経度: ${longitude}）、携帯電話を向けている方向（北からのコンパス方位: ${heading.toFixed(2)}度、地平線からのピッチ: ${pitch.toFixed(2)}度）、そして現在のUTC時刻（${new Date().toUTCString()}）に基づき、ユーザーの視界に直接入る最も目立つ星座と最も明るい星を5〜7個特定してください。視野角は60度と仮定します。提供されたスキーマに一致するオブジェクトのJSON配列のみを返してください。他のテキスト、マークダウン、説明は一切含めないでください。`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: celestialObjectSchema,
        },
        temperature: 0.2,
      },
    });

    const jsonString = response.text.trim();
    const data = JSON.parse(jsonString);
    return data as CelestialObject[];
  } catch (error) {
    console.error('Geminiからの天体データの取得エラー:', error);
    if (error instanceof Error) {
        throw new Error(`Gemini APIエラー: ${error.message}`);
    }
    throw new Error('Gemini APIからのデータ取得中に不明なエラーが発生しました。');
  }
};