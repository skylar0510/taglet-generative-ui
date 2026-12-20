import { jsx as _jsx } from "react/jsx-runtime";
import React, { createContext, useContext, useMemo, useRef } from "react";
import { createLocalStateStore } from "./core.js";
const TagletContext = createContext(null);
const EMPTY_PALETTE = Object.freeze({});
const EMPTY_SOURCES = Object.freeze([]);
function defaultStorage() {
    try {
        return window.localStorage;
    }
    catch {
        return null;
    }
}
export function TagletProvider({ dark = false, palette = EMPTY_PALETTE, allowedImageSources = EMPTY_SOURCES, stateStore = null, bridgeAlias = "", labels = null, onSendPrompt, onSendImage, onActionConfirm, onCallAction, onCopyText, onToast, onAction, onNotify, children, }) {
    const defaultStoreRef = useRef(null);
    if (!defaultStoreRef.current) {
        defaultStoreRef.current = createLocalStateStore(defaultStorage());
    }
    const callbacksRef = useRef({
        onSendPrompt,
        onSendImage,
        onActionConfirm,
        onCallAction,
        onCopyText,
        onToast,
        onAction,
        onNotify,
    });
    callbacksRef.current = {
        onSendPrompt,
        onSendImage,
        onActionConfirm,
        onCallAction,
        onCopyText,
        onToast,
        onAction,
        onNotify,
    };
    const paletteKey = JSON.stringify(palette || EMPTY_PALETTE);
    const stablePalette = useMemo(() => (palette && Object.keys(palette).length ? palette : EMPTY_PALETTE), [paletteKey]);
    const sourcesKey = JSON.stringify(allowedImageSources || EMPTY_SOURCES);
    const stableSources = useMemo(() => Array.isArray(allowedImageSources) && allowedImageSources.length
        ? allowedImageSources
        : EMPTY_SOURCES, [sourcesKey]);
    const resolvedStore = stateStore || defaultStoreRef.current;
    const value = useMemo(() => ({
        dark: Boolean(dark),
        palette: stablePalette,
        allowedImageSources: stableSources,
        stateStore: resolvedStore,
        bridgeAlias,
        labels,
        callbacksRef,
    }), [dark, stablePalette, stableSources, resolvedStore, bridgeAlias, labels]);
    return (_jsx(TagletContext.Provider, { value: value, children: _jsx("div", { className: "tl-root", "data-theme": dark ? "dark" : "light", children: children }) }));
}
export function useTaglet() {
    return useContext(TagletContext);
}
