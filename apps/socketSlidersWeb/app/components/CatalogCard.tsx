import { useEffect, useMemo, useRef, useState, Suspense, type RefObject } from "react";
import { Canvas, useLoader } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera, View } from "@react-three/drei";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Link } from "react-router";
import { ExternalLink, Box, Wand2 } from "lucide-react";
import { type CatalogItem, generatorLinkFor, isMetricItem } from "~/lib/catalog-data";
import { splitLabelGeometry } from "~/lib/stl-label-split";
import {
  DEFAULT_LABEL_COLOR,
  defaultSocketColor,
} from "~/lib/generator-utils";

const RAIL_COLOR = "#7a7a7a";

function STLPreview({ item }: { item: CatalogItem }) {
  const geometry = useLoader(STLLoader, item.stlPath);
  const isSlider = item.category === "slider";

  const centeredGeometry = useMemo(() => {
    // Sliders are split so the raised label can be colored separately
    const geo = isSlider ? splitLabelGeometry(geometry) : geometry.clone();
    // Rail STLs are Z-up but the viewer is Y-up; stand rails upright so the
    // channel faces up
    if (!isSlider) geo.rotateX(-Math.PI / 2);
    geo.computeBoundingBox();
    const center = new THREE.Vector3();
    geo.boundingBox!.getCenter(center);
    geo.translate(-center.x, -center.y, -center.z);
    return geo;
  }, [geometry, isSlider]);

  if (!isSlider) {
    return (
      <mesh geometry={centeredGeometry}>
        <meshStandardMaterial color={RAIL_COLOR} roughness={0.4} metalness={0.1} />
      </mesh>
    );
  }

  // Metric sliders are blue and white, SAE sliders red and white
  return (
    <mesh geometry={centeredGeometry}>
      <meshStandardMaterial
        attach="material-0"
        color={defaultSocketColor(isMetricItem(item))}
        roughness={0.4}
        metalness={0.1}
      />
      <meshStandardMaterial
        attach="material-1"
        color={DEFAULT_LABEL_COLOR}
        roughness={0.4}
        metalness={0.1}
      />
    </mesh>
  );
}

function LoadingFallback() {
  return (
    <mesh>
      <boxGeometry args={[10, 10, 10]} />
      <meshStandardMaterial color="#cccccc" wireframe />
    </mesh>
  );
}

/**
 * One Canvas shared by every catalog card. Browsers cap active WebGL contexts
 * (~16 in Chrome) and drop the oldest when exceeded, so instead of a Canvas
 * per card, each card renders a drei <View> that this Canvas draws into via
 * scissoring. Render it once, inside the element passed as `eventSource`
 * (which must also contain the cards).
 */
export function CatalogPreviewCanvas({
  eventSource,
}: {
  eventSource: RefObject<HTMLElement | null>;
}) {
  return (
    <Canvas
      eventSource={eventSource as RefObject<HTMLElement>}
      eventPrefix="client"
      gl={{ antialias: true }}
      // Fixed over the viewport; z-30 keeps it under the sticky header (z-50)
      // and catalog filter bar (z-40). Pointer events pass through to cards.
      className="!fixed inset-0 z-30 !pointer-events-none"
      style={{ position: "fixed", width: "100vw", height: "100vh" }}
    >
      <View.Port />
    </Canvas>
  );
}

// Only load a card's STL while it is on or near the screen.
function useNearViewport<T extends Element>(rootMargin = "200px") {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { rootMargin }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [rootMargin]);

  return [ref, visible] as const;
}

interface CatalogCardProps {
  item: CatalogItem;
}

export function CatalogCard({ item }: CatalogCardProps) {
  const [previewRef, previewVisible] = useNearViewport<HTMLDivElement>();
  // OrbitControls must listen on this card's view, not the shared event
  // source, or dragging one preview would rotate them all
  const [viewEl, setViewEl] = useState<HTMLElement | null>(null);

  return (
    <Card className="bg-card/90 backdrop-blur-sm overflow-hidden flex flex-col h-full">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <Box className="h-5 w-5 text-primary" />
          </div>
          <div>
            <CardTitle className="text-lg">{item.name}</CardTitle>
            <Badge variant="secondary" className="mt-1">
              {item.category}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0 flex flex-col flex-1">
        {/* 3D Preview */}
        <div
          ref={previewRef}
          className="h-64 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-hidden"
        >
          {previewVisible && (
            <View ref={setViewEl as never} className="h-full w-full">
              <PerspectiveCamera makeDefault position={[80, 60, 80]} fov={50} />
              <ambientLight intensity={0.5} />
              <directionalLight position={[10, 10, 5]} intensity={1} />
              <directionalLight position={[-10, -10, -5]} intensity={0.3} />

              <Suspense fallback={<LoadingFallback />}>
                <STLPreview item={item} />
              </Suspense>

              {viewEl && (
                <OrbitControls
                  domElement={viewEl}
                  enablePan={false}
                  minDistance={30}
                  maxDistance={200}
                />
              )}
            </View>
          )}
        </div>

        {/* Description */}
        <p className="text-muted-foreground mt-4 flex-1">{item.description}</p>

        {/* Download Button */}
        {item.downloadUrl ? (
          <Button asChild className="w-full mt-4">
            <a href={item.downloadUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" />
              View on MakerWorld
            </a>
          </Button>
        ) : (
          <>
            <Button variant="outline" className="w-full mt-4" disabled>
              <ExternalLink className="mr-2 h-4 w-4" />
              Coming soon to MakerWorld
            </Button>
            <Button asChild variant="secondary" className="w-full mt-2">
              <Link to={generatorLinkFor(item)}>
                <Wand2 className="mr-2 h-4 w-4" />
                {item.category === "rail" ? "Make sliders in Generator" : "Customize in Generator"}
              </Link>
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
