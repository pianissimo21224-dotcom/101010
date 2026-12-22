import React, { useCallback, useEffect, useState } from "react";
import { api } from "./api/client";
import HeaderBar from "./components/HeaderBar";
import PlaceExplorer from "./components/PlaceExplorer";
import PlaceDetailModal from "./components/PlaceDetailModal";
import BoardSection from "./components/BoardSection";
import PostDetailModal from "./components/PostDetailModal";
import StatusPanel from "./components/StatusPanel";

export default function App() {
  const [activeTab, setActiveTab] = useState("places");
  const [health, setHealth] = useState(null);
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [selectedPostId, setSelectedPostId] = useState(null);
  const [prefillPlace, setPrefillPlace] = useState(null);
  const [boardRefreshToken, setBoardRefreshToken] = useState(0);
  const [toast, setToast] = useState("");

  const showToast = useCallback((message) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshHealth = useCallback(async () => {
    try {
      const data = await api.getHealth();
      setHealth(data);
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  function handleWriteReviewForPlace(place) {
    setSelectedPlace(null);
    setPrefillPlace(place);
    setActiveTab("board");
    showToast(`'${place.title}' 후기 작성으로 이동했습니다.`);
  }

  return (
    <div className="app-shell">
      <HeaderBar activeTab={activeTab} onChangeTab={setActiveTab} health={health} />

      <main className="container main-content">
        {activeTab === "places" && (
          <PlaceExplorer
            onSelectPlace={(p) => setSelectedPlace(p)}
            onWriteReviewForPlace={handleWriteReviewForPlace}
            onHealthRefresh={refreshHealth}
          />
        )}

        {activeTab === "board" && (
          <BoardSection
            prefillPlace={prefillPlace}
            onClearPrefillPlace={() => setPrefillPlace(null)}
            onOpenPlace={(p) => setSelectedPlace(p)}
            onOpenPost={(id) => setSelectedPostId(id)}
            refreshToken={boardRefreshToken}
            onToast={showToast}
          />
        )}

        {activeTab === "status" && (
          <StatusPanel health={health} onRefresh={refreshHealth} onToast={showToast} />
        )}
      </main>

      <PlaceDetailModal
        placeRef={selectedPlace}
        onClose={() => setSelectedPlace(null)}
        onWriteReview={handleWriteReviewForPlace}
        onOpenPost={(id) => {
          setSelectedPlace(null);
          setSelectedPostId(id);
        }}
        onHealthRefresh={refreshHealth}
      />

      <PostDetailModal
        postId={selectedPostId}
        onClose={() => setSelectedPostId(null)}
        onOpenPlace={(p) => setSelectedPlace(p)}
        onMutated={() => setBoardRefreshToken((n) => n + 1)}
        onToast={showToast}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
