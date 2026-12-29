import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type { ScenarioGeography } from '../game/schema';
import type { GameMap, Player, PlayerId, Property, Station, StationId } from '../game/types';
import { CATEGORY_ORDER } from './art/categories';
import { playerColor } from './constants';
import { Icon } from './Icon';
import { placeLabels, type Box, type LabelRequest } from './map/labels';
import { describeStation, dominantCategory, markerRadius, summarizeOwnership } from './map/markers';
import { layoutPieces } from './map/pieces';
import { buildRouteModel, type RouteModel } from './map/routeModel';
import { buildSearchIndex } from './map/search';
import {
  FOCUS_SCALE,
  READABLE_SCALE,
  clampView,
  easeViewToward,
  followView,
  isVisible,
  labelFontSize,
  markerScale,
  panBy,
  pieceScale,
  scaleBucket,
  scaleLimits,
  screenToMap,
  viewBoxOf,
  viewNear,
  zoomAround,
  type MapView,
  type Size,
} from './map/viewport';
import { MapLegend } from './MapLegend';
import { PieceLayer, type TravelingPiece } from './PieceLayer';
import type { FeedHighlight } from './results/feed';
import { MapHighlight } from './results/MapHighlight';
import { RouteLayer } from './RouteLayer';
import { getScenarioAppearance } from './scenery';
import { mapBounds, type Point } from './scenery/geometry';
import { StationInfoCard } from './StationInfoCard';
import { StationSearch } from './StationSearch';
import { StationView } from './StationView';
import { ArrivalFlash, TravelRouteLine, TravelRouteStops } from './TravelRoute';
import { completedSteps, pointOnPath, travelProgress, type TravelTiming } from './turn/travel';

export interface FocusRequest {
  stationId: StationId;
  /** 同じ駅を続けて指定しても移動させるための連番 */
  nonce: number;
  /** 移動先を選んでいる間なら、その駅の近くの移動候補も一緒に枠に入れる(駅名が読める倍率まで) */
  withNearbyCandidates?: boolean;
}

interface MapStageProps {
  map: GameMap;
  scenarioId: string;
  geography?: ScenarioGeography;
  /** 路線の描画情報。省略するとシナリオの外観から組み立てる */
  routeModel?: RouteModel;
  /** 盤面に表示するプレイヤー(破産者を除く) */
  players: Player[];
  /** 物件(駅マークの業種の絵柄と所有状況に使う)。省略時は共通の建物の絵柄で、所有状況を出さない */
  properties?: Property[];
  currentPlayerId: string;
  /** 手番の駒を大きく目立たせるか(ゲーム終了後は false) */
  showTurn?: boolean;
  /** 移動先の候補。空でなければ「移動先を選んでいる最中」として候補以外を操作対象から外す */
  reachableStationIds: StationId[];
  destinationStationId: StationId;
  /** 選択中の駅(移動先を選んでいる最中は候補のいずれか) */
  selectedStationId?: StationId | null;
  /** 駅を選んだとき。選ぶだけで移動はしない(移動の確定は別の操作) */
  onSelectStation?: (stationId: StationId) => void;
  /** ヘッダー・手番の操作部から「この駅を表示」を頼むとき */
  focusRequest?: FocusRequest | null;
  /**
   * 移動先の候補を指す・選ぶと見せる経路の下見(出発駅から候補まで、出目の歩数ちょうどの合法な経路)。
   * tentative は候補を指しているだけのとき(選んだ候補より控えめに描く)
   */
  routePreview?: { stationIds: StationId[]; tentative: boolean } | null;
  /** 移動の演出。渡されている間は、その駒を経路に沿って駅から駅へ動かし、カメラで追う */
  travel?: MapTravel | null;
  /** 移動候補を指したとき・指すのをやめたとき(null) */
  onHoverStation?: (stationId: StationId | null) => void;
  /** 結果の帯が見せている目的地の行に合わせて強調する駅(到着した目的地・次の目的地)と駒 */
  highlights?: FeedHighlight[];
  /** 保有物件を見ているプレイヤー。その人が物件を持つ駅をプレイヤー色の輪で囲む(移動先を選んでいる間は出さない) */
  ownerHighlightId?: PlayerId | null;
  /** 所有状況の説明に使うプレイヤー名(破産者を含む全員)。省略時は players の名前 */
  playerNames?: Map<PlayerId, string>;
  /** 駅情報に添える内容(この駅の物件と所有者など) */
  renderStationDetails?: (stationId: StationId) => ReactNode;
}

/** 盤面で見せる移動の演出(turn/hooks.ts の ActiveTravel のうち盤面が使うもの) */
export interface MapTravel {
  /** 演出の目印。変わったら演出を最初からやり直す */
  key: string;
  playerId: PlayerId;
  /** 出発駅から到着駅までの駅の並び */
  path: StationId[];
  timing: TravelTiming;
}

/** タップとドラッグを分けるしきい値(画面ピクセル) */
const TAP_SLOP: Record<string, number> = { mouse: 5, pen: 8, touch: 12 };
/** タップした位置からこの距離(画面ピクセル)以内の最寄り駅を選ぶ。小さい駅も指で選べるようにする */
const TAP_REACH = 30;
const ZOOM_STEP = 1.4;
/** 駅に寄るとき、画面端からこれだけ内側に収まっていなければ動かす */
const VISIBLE_INSET = 90;
/** 移動中の駒を追うとき、駒が画面端からこれより内側に来るよう動かす(画面の短辺に対する割合と上限) */
const FOLLOW_INSET_RATIO = 0.26;
const FOLLOW_INSET_MAX = 150;
/** カメラの追従の滑らかさ(ミリ秒。小さいほど素早く追いつく) */
const FOLLOW_EASE_MS = 150;
/** カメラは駒の少し先(歩数)を追い、駒が画面の端に寄りすぎないようにする */
const FOLLOW_LEAD = 0.7;
/** 到着の輪を出しておく時間(ミリ秒) */
const ARRIVAL_FLASH_MS = 1100;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * 盤面(背景イラスト + 路線 + 駅 + 駒)と、その上に重ねる地図操作・駅情報・凡例。
 * パン(ドラッグ・ホイール・矢印キー)とズーム(ボタン・Ctrl+ホイール・ピンチ・+/-キー)を
 * どのシナリオでも同じ操作で使える。シナリオ固有なのは背景イラストと路線色だけ。
 */
export function MapStage({
  map,
  scenarioId,
  geography,
  routeModel,
  players,
  properties,
  currentPlayerId,
  showTurn = true,
  reachableStationIds,
  destinationStationId,
  selectedStationId = null,
  onSelectStation,
  focusRequest,
  routePreview = null,
  travel = null,
  onHoverStation,
  highlights = [],
  ownerHighlightId = null,
  playerNames,
  renderStationDetails,
}: MapStageProps) {
  const idPrefix = 'map' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const appearance = getScenarioAppearance(scenarioId);
  const { Scenery } = appearance;
  const bounds = useMemo(() => mapBounds(map), [map]);
  const model = useMemo(
    () =>
      routeModel ?? buildRouteModel(map, geography, appearance.lineStyles, appearance.lineStubs),
    [routeModel, map, geography, appearance],
  );
  const searchIndex = useMemo(() => buildSearchIndex(map, model), [map, model]);
  const stationById = useMemo(() => new Map(map.stations.map((s) => [s.id, s])), [map]);
  const stationPositions = useMemo(
    () => new Map(map.stations.map((s) => [s.id, s.position])),
    [map],
  );
  // 駅ごとの物件の業種(絵柄)と所有者・所有状況の説明。物件の順は駅データの propertyIds に合わせる
  const playerNamesFallback = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const names = playerNames ?? playerNamesFallback;
  const categories = useMemo(() => {
    if (!properties) return CATEGORY_ORDER;
    const present = new Set(properties.map((p) => p.category));
    return CATEGORY_ORDER.filter((category) => present.has(category));
  }, [properties]);

  const stationArt = useMemo(() => {
    const result = new Map<
      StationId,
      { category?: string; owners: (PlayerId | null)[]; ownership: string }
    >();
    if (!properties) return result;
    const byId = new Map(properties.map((p) => [p.id, p]));
    for (const station of map.stations) {
      const list = station.propertyIds
        .map((id) => byId.get(id))
        .filter((p): p is Property => p !== undefined);
      if (list.length === 0) continue;
      const owners = list.map((p) => p.ownerPlayerId);
      result.set(station.id, {
        category: dominantCategory(list),
        owners,
        ownership: summarizeOwnership(owners, (id) => names.get(id) ?? id),
      });
    }
    return result;
  }, [map, properties, names]);

  const choosing = reachableStationIds.length > 0;
  const reachableKey = reachableStationIds.join(',');
  const candidateSet = useMemo(
    () => new Set(reachableKey ? reachableKey.split(',') : []),
    [reachableKey],
  );
  const currentPlayer = players.find((p) => p.id === currentPlayerId);
  const currentStationId = currentPlayer?.currentStationId ?? map.stations[0].id;
  const selectedCandidate =
    choosing && selectedStationId && candidateSet.has(selectedStationId) ? selectedStationId : null;

  // 駅情報カードに出す駅。選択が変わったら追従し、検索・ジャンプでは候補外の駅も表示できる
  const [infoId, setInfoId] = useState<StationId | null>(null);
  const [prevSelected, setPrevSelected] = useState(selectedStationId);
  if (prevSelected !== selectedStationId) {
    setPrevSelected(selectedStationId);
    if (selectedStationId) setInfoId(selectedStationId);
  }
  const [highlightLineId, setHighlightLineId] = useState<string | null>(null);

  // --- 表示範囲(パン・ズーム) ---
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [view, setViewState] = useState<MapView | null>(null);
  const sizeRef = useRef<Size | null>(null);
  const viewRef = useRef<MapView | null>(null);
  const fittedRef = useRef(false);
  const animation = useRef<number | null>(null);
  /** 移動中の駒をカメラで追っているか。プレイヤーが地図を動かしたら、その移動の間は追わない */
  const followRef = useRef(false);
  const startPoint = useRef<Point>(stationById.get(currentStationId)?.position ?? { x: 0, y: 0 });

  const applyView = useCallback(
    (next: MapView) => {
      const viewport = sizeRef.current;
      if (!viewport) return;
      const clamped = clampView(next, bounds, viewport, scaleLimits(bounds, viewport));
      viewRef.current = clamped;
      setViewState(clamped);
    },
    [bounds],
  );

  const stopAnimation = useCallback(() => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
  }, []);

  const animateTo = useCallback(
    (target: MapView) => {
      const viewport = sizeRef.current;
      const from = viewRef.current;
      if (!viewport || !from) return;
      const to = clampView(target, bounds, viewport, scaleLimits(bounds, viewport));
      stopAnimation();
      // 頼まれて地図を動かすときは、移動中の駒の追従をやめる
      followRef.current = false;
      if (prefersReducedMotion()) {
        applyView(to);
        return;
      }
      const started = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - started) / 380);
        const e = 1 - (1 - t) ** 3;
        applyView({
          cx: from.cx + (to.cx - from.cx) * e,
          cy: from.cy + (to.cy - from.cy) * e,
          scale: from.scale * (to.scale / from.scale) ** e,
        });
        animation.current = t < 1 ? requestAnimationFrame(step) : null;
      };
      animation.current = requestAnimationFrame(step);
    },
    [bounds, applyView, stopAnimation],
  );

  const fitAll = useCallback(() => {
    const viewport = sizeRef.current;
    if (!viewport) return;
    fittedRef.current = true;
    animateTo({
      cx: bounds.width / 2,
      cy: bounds.height / 2,
      scale: scaleLimits(bounds, viewport).fit,
    });
  }, [bounds, animateTo]);

  /** 駅へ寄る(引きすぎていれば既定の倍率まで拡大する) */
  const focusStation = useCallback(
    (stationId: StationId) => {
      const position = stationById.get(stationId)?.position;
      const current = viewRef.current;
      if (!position || !current) return;
      fittedRef.current = false;
      animateTo({ cx: position.x, cy: position.y, scale: Math.max(current.scale, FOCUS_SCALE) });
    },
    [stationById, animateTo],
  );

  /** 見えていなければ、倍率を変えずに駅が中央に来るよう動かす */
  const revealStation = useCallback(
    (stationId: StationId) => {
      const position = stationById.get(stationId)?.position;
      const current = viewRef.current;
      const viewport = sizeRef.current;
      if (!position || !current || !viewport) return;
      if (isVisible(current, viewport, position, VISIBLE_INSET)) return;
      fittedRef.current = false;
      animateTo({ ...current, cx: position.x, cy: position.y });
    },
    [stationById, animateTo],
  );

  /**
   * 駅とその近くの移動候補を、駅名が読める倍率のまま見せる表示(遠い候補のためには引かない)。
   * 候補全体を一度に見せると大きな出目で地図がごく小さくなり、どこへ行けるかを探す楽しみもなくなるため、
   * 遠くの候補はプレイヤーが地図を動かして探す(全体表示もいつでも使える)。
   */
  const nearbyView = useCallback(
    (stationId: StationId) => {
      const viewport = sizeRef.current;
      const anchor = stationById.get(stationId)?.position;
      if (!viewport || !anchor) return null;
      const candidates = [...candidateSet]
        .map((id) => stationById.get(id)?.position)
        .filter((p): p is Point => p !== undefined);
      return viewNear(anchor, candidates, viewport, scaleLimits(bounds, viewport));
    },
    [candidateSet, stationById, bounds],
  );

  // 画面の大きさを追い、最初の表示を決める(小さいマップは全体、大きいマップは現在地に寄せる)
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const update = () => {
      const next = { width: element.clientWidth, height: element.clientHeight };
      if (next.width === 0 || next.height === 0) return;
      sizeRef.current = next;
      setSize(next);
      const limits = scaleLimits(bounds, next);
      if (!viewRef.current) {
        const fit = limits.fit >= READABLE_SCALE;
        fittedRef.current = fit;
        applyView(
          fit
            ? { cx: bounds.width / 2, cy: bounds.height / 2, scale: limits.fit }
            : { cx: startPoint.current.x, cy: startPoint.current.y, scale: FOCUS_SCALE },
        );
      } else if (fittedRef.current) {
        applyView({ cx: bounds.width / 2, cy: bounds.height / 2, scale: limits.fit });
      } else {
        applyView(viewRef.current);
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [bounds, applyView]);

  useEffect(() => stopAnimation, [stopAnimation]);

  // --- 移動の演出: 駒を経路に沿って動かし、必要ならカメラで追う ---
  const travelPoints = useMemo(() => {
    if (!travel) return null;
    const points = travel.path.map((id) => stationById.get(id)?.position);
    return points.every((p): p is Point => p !== undefined) ? points : null;
  }, [travel, stationById]);
  const [travelFrame, setTravelFrame] = useState<{ key: string; progress: number } | null>(null);
  // 新しい演出の最初の描画では、前の演出の進み具合を使わない(到着駅に一瞬映らないように)
  const travelAt = travel && travelFrame?.key === travel.key ? travelFrame.progress : 0;
  useEffect(() => {
    if (!travel || !travelPoints) return;
    const { key, timing } = travel;
    const steps = travelPoints.length - 1;
    stopAnimation();
    followRef.current = true;
    const started = performance.now();
    let last = started;
    let frame = 0;
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - started);
      const progress = travelProgress(elapsed, timing, steps);
      setTravelFrame((prev) =>
        prev && prev.key === key && prev.progress === progress ? prev : { key, progress },
      );
      const current = viewRef.current;
      const viewport = sizeRef.current;
      if (followRef.current && current && viewport) {
        const lead = pointOnPath(travelPoints, Math.min(steps, progress + FOLLOW_LEAD)).point;
        const inset = Math.min(
          FOLLOW_INSET_MAX,
          Math.min(viewport.width, viewport.height) * FOLLOW_INSET_RATIO,
        );
        const target = followView(current, viewport, lead, inset);
        if (target !== current) {
          applyView(easeViewToward(current, target, 1 - Math.exp(-(now - last) / FOLLOW_EASE_MS)));
        }
      }
      last = Math.max(last, now);
      // 到着後の短い間もカメラが追いつくまで続ける
      frame = elapsed < timing.totalMs ? requestAnimationFrame(tick) : 0;
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      followRef.current = false;
    };
  }, [travel, travelPoints, stopAnimation, applyView]);

  // 演出が終わったら(スキップを含む)、到着駅に一度だけ輪を広げて着いたことを示す
  const [arrival, setArrival] = useState<{
    key: string;
    stationId: StationId;
    playerId: PlayerId;
  } | null>(null);
  const [prevTravel, setPrevTravel] = useState<MapTravel | null>(travel);
  if (prevTravel !== travel) {
    setPrevTravel(travel);
    setArrival(
      prevTravel && !travel
        ? {
            key: prevTravel.key,
            stationId: prevTravel.path[prevTravel.path.length - 1],
            playerId: prevTravel.playerId,
          }
        : null,
    );
  }
  useEffect(() => {
    if (!arrival) return;
    const timer = window.setTimeout(() => setArrival(null), ARRIVAL_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [arrival]);

  // 手番が替わったら現在地を、サイコロを振ったら現在地と近くの候補を見せる
  useEffect(() => {
    revealStation(currentStationId);
  }, [currentStationId, revealStation]);
  useEffect(() => {
    if (!reachableKey) return;
    const current = viewRef.current;
    const viewport = sizeRef.current;
    const target = nearbyView(currentStationId);
    if (!current || !viewport || !target) return;
    // すでに現在地と近くの候補が見えていれば動かさない
    const hidden = target.shown.some((p) => !isVisible(current, viewport, p, VISIBLE_INSET * 0.6));
    if (hidden) {
      fittedRef.current = false;
      animateTo(target.view);
    }
    // 候補が出た時点で一度だけ見せる(以降の候補の選び直しでは動かさない)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reachableKey]);
  useEffect(() => {
    if (selectedStationId) revealStation(selectedStationId);
  }, [selectedStationId, revealStation]);
  useEffect(() => {
    if (!focusRequest) return;
    const nearby = focusRequest.withNearbyCandidates ? nearbyView(focusRequest.stationId) : null;
    if (nearby && nearby.shown.length > 1) {
      fittedRef.current = false;
      animateTo(nearby.view);
    } else {
      focusStation(focusRequest.stationId);
    }
    setInfoId(focusRequest.stationId);
    // 頼まれたときだけ動かす(候補が変わっただけでは動かさない)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  // --- 操作 ---
  const selectStation = useCallback(
    (stationId: StationId) => {
      setInfoId(stationId);
      if (!choosing || candidateSet.has(stationId)) onSelectStation?.(stationId);
    },
    [choosing, candidateSet, onSelectStation],
  );

  const zoomBy = useCallback(
    (factor: number, point?: Point) => {
      const current = viewRef.current;
      const viewport = sizeRef.current;
      if (!current || !viewport) return;
      stopAnimation();
      followRef.current = false;
      fittedRef.current = false;
      applyView(zoomAround(current, viewport, current.scale * factor, point));
    },
    [applyView, stopAnimation],
  );

  // ホイール: 通常はパン、Ctrl/⌘(トラックパッドのピンチを含む)で拡大・縮小。
  // React の onWheel は passive で既定動作を止められないため直接登録する
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      const current = viewRef.current;
      if (!current) return;
      event.preventDefault();
      stopAnimation();
      followRef.current = false;
      fittedRef.current = false;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      if (event.ctrlKey || event.metaKey) {
        const rect = element.getBoundingClientRect();
        const factor = Math.exp(-event.deltaY * unit * 0.0025);
        zoomBy(factor, { x: event.clientX - rect.left, y: event.clientY - rect.top });
      } else {
        applyView(panBy(current, -event.deltaX * unit, -event.deltaY * unit));
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [applyView, stopAnimation, zoomBy]);

  // ドラッグでパン、2本指でピンチ。動かさずに離したらタップとして最寄りの駅を選ぶ
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{
    moved: boolean;
    start: Point;
    last: Point;
    pinch?: { distance: number; mid: Point; view: MapView };
  } | null>(null);
  const pressing = useRef(false);

  const localPoint = (event: PointerEvent) => {
    const rect = frame.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const pinchState = () => {
    const [a, b] = [...pointers.current.values()];
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  };

  const bucket = scaleBucket(view?.scale ?? 1);
  const markScale = markerScale(bucket);

  // 駒の並びは駒の倍率の座標で計算する(駅マークの半径を駒の座標に直して渡す)
  const pieceK = pieceScale(bucket);
  // 移動中の駒は駅の台から外す(台と駅名の位置は残りの駒で決める)
  const travelerId = travelPoints ? (travel?.playerId ?? null) : null;
  const pieceGroups = useMemo(
    () =>
      layoutPieces(
        players.filter((p) => p.id !== travelerId),
        showTurn ? currentPlayerId : null,
        (id) => {
          const station = stationById.get(id);
          return station ? (markerRadius(station) * markScale) / pieceK : 0;
        },
      ),
    [players, travelerId, currentPlayerId, showTurn, stationById, markScale, pieceK],
  );

  const handleTap = (point: Point) => {
    const current = viewRef.current;
    const viewport = sizeRef.current;
    if (!current || !viewport) return;
    const target = screenToMap(current, viewport, point);
    const pool = choosing ? map.stations.filter((s) => candidateSet.has(s.id)) : map.stations;
    let best: (typeof pool)[number] | null = null;
    let bestDistance = Infinity;
    for (const station of pool) {
      const d = Math.hypot(station.position.x - target.x, station.position.y - target.y);
      if (d < bestDistance) {
        best = station;
        bestDistance = d;
      }
    }
    if (!best) return;
    const reach = Math.max(TAP_REACH / current.scale, (markerRadius(best) + 8) * markScale);
    if (bestDistance <= reach) selectStation(best.id);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const point = localPoint(event);
    pointers.current.set(event.pointerId, point);
    pressing.current = true;
    stopAnimation();
    followRef.current = false;
    if (pointers.current.size === 1) {
      gesture.current = { moved: false, start: point, last: point };
    } else if (pointers.current.size === 2 && viewRef.current) {
      gesture.current = {
        moved: true,
        start: point,
        last: point,
        pinch: { ...pinchState(), view: viewRef.current },
      };
    }
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    const point = localPoint(event);
    pointers.current.set(event.pointerId, point);
    const g = gesture.current;
    const viewport = sizeRef.current;
    const current = viewRef.current;
    if (!viewport || !current) return;
    if (g.pinch && pointers.current.size >= 2) {
      const { distance, mid } = pinchState();
      const zoomed = zoomAround(
        g.pinch.view,
        viewport,
        g.pinch.view.scale * (distance / g.pinch.distance),
        g.pinch.mid,
      );
      fittedRef.current = false;
      applyView(panBy(zoomed, mid.x - g.pinch.mid.x, mid.y - g.pinch.mid.y));
      return;
    }
    const slop = TAP_SLOP[event.pointerType] ?? 6;
    if (!g.moved && Math.hypot(point.x - g.start.x, point.y - g.start.y) > slop) {
      g.moved = true;
      frame.current?.setPointerCapture(event.pointerId);
    }
    if (g.moved) {
      fittedRef.current = false;
      applyView(panBy(current, point.x - g.last.x, point.y - g.last.y));
    }
    g.last = point;
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    const g = gesture.current;
    if (pointers.current.size === 0) {
      if (g && !g.moved && event.type === 'pointerup') handleTap(localPoint(event));
      gesture.current = null;
      pressing.current = false;
    } else if (g) {
      // ピンチの指を1本離したら、残りの指でパンを続ける
      const [rest] = [...pointers.current.values()];
      gesture.current = { moved: true, start: rest, last: rest };
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = viewRef.current;
    if (!current) return;
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [90, 0],
      ArrowRight: [-90, 0],
      ArrowUp: [0, 90],
      ArrowDown: [0, -90],
    };
    if (pan[event.key]) {
      event.preventDefault();
      stopAnimation();
      followRef.current = false;
      fittedRef.current = false;
      applyView(panBy(current, ...pan[event.key]));
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomBy(ZOOM_STEP);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      zoomBy(1 / ZOOM_STEP);
    } else if (event.key === '0') {
      event.preventDefault();
      fitAll();
    }
  };

  const handleCandidateFocus = useCallback(
    (stationId: StationId, event: FocusEvent) => {
      // マウス・タッチで押したときはタップ側で選ぶ(押しただけで選ばれないようにする)
      if (pressing.current) return;
      if (event.target === event.currentTarget) selectStation(stationId);
    },
    [selectStation],
  );

  // --- 描画 ---
  const fontSize = labelFontSize(bucket);
  const labels = useMemo(() => {
    const requests: LabelRequest[] = [];
    const obstacles: (Box & { id?: string })[] = [];
    const manyCandidates = candidateSet.size > 24;
    for (const station of map.stations) {
      const r = markerRadius(station) * markScale;
      const { x, y } = station.position;
      obstacles.push({ id: station.id, x: x - r, y: y - r, width: r * 2, height: r * 2 });
      let priority = 6;
      let force = false;
      if (station.id === selectedCandidate || station.id === infoId) [priority, force] = [0, true];
      else if (station.id === currentStationId) [priority, force] = [1, true];
      else if (station.id === destinationStationId) [priority, force] = [2, true];
      else if (candidateSet.has(station.id)) [priority, force] = [3, !manyCandidates];
      else if (station.propertyIds.length > 0) priority = 4;
      else if ((model.linesByStation.get(station.id)?.length ?? 0) > 1) priority = 5;
      requests.push({ id: station.id, text: station.name, x, y, radius: r, priority, force });
    }
    for (const badge of model.badges) {
      if (badge.kind !== 'terminus') continue;
      const half = 10 * markScale;
      obstacles.push({ x: badge.x - half, y: badge.y - half, width: half * 2, height: half * 2 });
    }
    // 駒と台の下に駅名が隠れないようにする(その駅自身の駅名も避ける)
    for (const group of pieceGroups) {
      const at = stationById.get(group.stationId)?.position;
      if (!at) continue;
      const { box } = group;
      obstacles.push({
        x: at.x + box.x * pieceK,
        y: at.y + box.y * pieceK,
        width: box.width * pieceK,
        height: box.height * pieceK,
      });
    }
    return placeLabels(requests, fontSize, obstacles);
  }, [
    map,
    model,
    pieceGroups,
    pieceK,
    stationById,
    markScale,
    fontSize,
    candidateSet,
    selectedCandidate,
    infoId,
    currentStationId,
    destinationStationId,
  ]);

  const scenery = useMemo(
    () => <Scenery map={map} width={bounds.width} height={bounds.height} idPrefix={idPrefix} />,
    [Scenery, map, bounds, idPrefix],
  );
  const routes = useMemo(
    () => (
      <RouteLayer map={map} model={model} highlightLineId={highlightLineId} markScale={markScale} />
    ),
    [map, model, highlightLineId, markScale],
  );

  const stations = useMemo(() => {
    // 重ね順: 薄くした駅 → 通常 → 候補 → 現在地(後に描くほど手前)。
    // 選択では並べ替えない(キーボードで候補を順に移るとき、Tab の順番が変わらないように)
    const rank = (id: StationId) => {
      if (id === currentStationId) return 3;
      if (candidateSet.has(id)) return 2;
      return choosing ? 0 : 1;
    };
    const ordered = [...map.stations].sort((a, b) => rank(a.id) - rank(b.id));
    return ordered.map((station) => (
      <StationView
        key={station.id}
        station={station}
        markScale={markScale}
        label={labels.get(station.id)}
        fontSize={fontSize}
        choosing={choosing}
        isCandidate={candidateSet.has(station.id)}
        isSelected={station.id === selectedCandidate || station.id === infoId}
        isDestination={station.id === destinationStationId}
        category={stationArt.get(station.id)?.category}
        owners={stationArt.get(station.id)?.owners}
        ownerHighlightId={choosing ? null : ownerHighlightId}
        description={describeStation(
          station,
          station.id === destinationStationId,
          stationArt.get(station.id)?.ownership,
        )}
        onSelect={selectStation}
        onFocusCandidate={handleCandidateFocus}
        onHover={onHoverStation}
      />
    ));
  }, [
    map,
    markScale,
    labels,
    fontSize,
    choosing,
    candidateSet,
    selectedCandidate,
    infoId,
    currentStationId,
    destinationStationId,
    stationArt,
    ownerHighlightId,
    selectStation,
    handleCandidateFocus,
    onHoverStation,
  ]);

  // 経路: 移動中はその経路、そうでなければ候補の下見
  const routeIds = travelPoints && travel ? travel.path : (routePreview?.stationIds ?? null);
  const routeStations = useMemo(() => {
    if (!routeIds) return null;
    const list = routeIds.map((id) => stationById.get(id));
    return list.length > 1 && list.every((s): s is Station => s !== undefined) ? list : null;
  }, [routeIds, stationById]);
  const routeColor = playerColor(travel?.playerId ?? currentPlayerId);
  const routeProgress = travelPoints ? travelAt : null;
  let traveler: TravelingPiece | null = null;
  if (travel && travelPoints) {
    const steps = travelPoints.length - 1;
    const { point, heading } = pointOnPath(travelPoints, travelAt);
    traveler = {
      playerId: travel.playerId,
      point,
      heading,
      remaining: steps - completedSteps(travelAt, steps),
    };
  }
  const arrivalAt = arrival ? stationById.get(arrival.stationId)?.position : undefined;

  const box = view && size ? viewBoxOf(view, size) : { x: 0, y: 0, ...bounds };
  const far = (view?.scale ?? 1) < 0.55;
  const limits = size ? scaleLimits(bounds, size) : null;
  const focusTarget = selectedCandidate ?? infoId;

  return (
    <section className={`map-stage ${choosing ? 'map-stage--choosing' : ''}`} aria-label={map.name}>
      <div
        ref={frame}
        className="map-viewport"
        tabIndex={0}
        aria-label="路線図(ドラッグ・矢印キーで移動、+/- で拡大縮小、0 で全体)"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
      >
        <svg
          className={`map-canvas ${far ? 'map-canvas--far' : ''}`}
          style={{ '--route-k': Math.min(markScale, 1.4) } as CSSProperties}
          viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
          preserveAspectRatio="xMidYMid meet"
          aria-label={map.name + ' 路線図'}
        >
          {scenery}
          {routes}
          {routeStations && (
            <TravelRouteLine
              points={routeStations.map((st) => st.position)}
              color={routeColor}
              markScale={markScale}
              progress={routeProgress}
              tentative={!travelPoints && routePreview?.tentative}
            />
          )}
          <g className="stations">{stations}</g>
          {routeStations && (
            <TravelRouteStops
              stations={routeStations}
              color={routeColor}
              markScale={markScale}
              progress={routeProgress}
            />
          )}
          {highlights.map((highlight) => {
            const station = stationById.get(highlight.stationId);
            return station ? (
              <MapHighlight
                key={highlight.key}
                highlight={highlight}
                station={station}
                markScale={markScale}
              />
            ) : null;
          })}
          {arrival && arrivalAt && (
            <ArrivalFlash
              key={arrival.key}
              at={arrivalAt}
              color={playerColor(arrival.playerId)}
              markScale={markScale}
            />
          )}
          <PieceLayer
            groups={pieceGroups}
            stationPositions={stationPositions}
            players={players}
            scale={pieceK}
            traveler={traveler}
            celebratePlayerIds={highlights.flatMap((h) =>
              h.tone === 'goal' && h.playerId ? [h.playerId] : [],
            )}
          />
        </svg>
      </div>

      <div className="map-overlay map-toolbar" role="toolbar" aria-label="地図の表示">
        <StationSearch
          map={map}
          index={searchIndex}
          categoryOf={(id) => stationArt.get(id)?.category}
          candidateIds={reachableStationIds}
          onPick={(id) => {
            selectStation(id);
            focusStation(id);
          }}
        />
        <button
          type="button"
          className="map-tool"
          onClick={() => {
            setInfoId(currentStationId);
            focusStation(currentStationId);
          }}
        >
          <Icon name="locate" size={16} />
          現在地
        </button>
        <button
          type="button"
          className="map-tool"
          onClick={() => {
            setInfoId(destinationStationId);
            focusStation(destinationStationId);
          }}
        >
          <Icon name="flag" size={16} />
          目的地
        </button>
        {focusTarget && (
          <button type="button" className="map-tool" onClick={() => focusStation(focusTarget)}>
            <Icon name="target" size={16} />
            選択中
          </button>
        )}
        {choosing && (
          // 候補の数だけを示す(候補全体へは寄せない。遠くの候補は地図を動かして探す)
          <span className="map-tool map-tool--accent map-tool--status">
            <Icon name="candidates" size={16} />
            候補 {candidateSet.size}駅
          </span>
        )}
      </div>

      <div className="map-overlay map-zoom" role="group" aria-label="拡大・縮小">
        <button
          type="button"
          className="map-zoom-button"
          onClick={() => zoomBy(ZOOM_STEP)}
          disabled={!!limits && !!view && view.scale >= limits.max - 1e-6}
          aria-label="拡大"
          title="拡大(+ キー / Ctrl+ホイール / ピンチ)"
        >
          <Icon name="plus" />
        </button>
        <span className="map-zoom-level" aria-hidden="true">
          {view ? `${Math.round(view.scale * 100)}%` : ''}
        </span>
        <button
          type="button"
          className="map-zoom-button"
          onClick={() => zoomBy(1 / ZOOM_STEP)}
          disabled={!!limits && !!view && view.scale <= limits.min + 1e-6}
          aria-label="縮小"
          title="縮小(- キー / Ctrl+ホイール / ピンチ)"
        >
          <Icon name="minus" />
        </button>
        <button
          type="button"
          className="map-zoom-button"
          onClick={fitAll}
          aria-label="全体を表示"
          title="全体を表示(0 キー)"
        >
          <Icon name="fit" />
        </button>
      </div>

      {infoId && (
        <div className="map-overlay map-info">
          <StationInfoCard
            map={map}
            model={model}
            stationId={infoId}
            category={stationArt.get(infoId)?.category}
            isDestination={infoId === destinationStationId}
            candidate={choosing ? candidateSet.has(infoId) : undefined}
            onClose={() => setInfoId(null)}
          >
            {renderStationDetails?.(infoId)}
          </StationInfoCard>
        </div>
      )}

      <div className="map-overlay map-legend-anchor">
        <MapLegend
          categories={categories}
          lines={model.lines}
          highlightLineId={highlightLineId}
          onHighlightLine={setHighlightLineId}
          hasWalkTransfers={model.walkEdges.length > 0}
          hasStubs={model.stubs.length > 0}
          credits={geography?.credits}
          choosing={choosing}
        />
      </div>
    </section>
  );
}
