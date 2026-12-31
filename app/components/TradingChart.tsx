"use client";

import { createChart, ColorType, CandlestickSeries, CrosshairMode, HistogramSeries, LineSeries } from 'lightweight-charts';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useChartTheme } from '../lib/chartTheme';
import { Maximize2, Minimize2 } from 'lucide-react';

interface CandleData {
    time: string | number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume?: number;
}

interface PriceLine {
    price: number;
    color: string;
    title: string;
}

interface TradingChartProps {
    data: CandleData[];
    title: string;
    onTimeframeChange?: (timeframe: string) => void;
    currentTimeframe?: string;
    currencySymbol?: string;
    seamless?: boolean;
    priceLines?: PriceLine[];
    /** Timeframe buttons to show. Pass [] to hide the control (e.g. when the page has its own). */
    timeframes?: string[];
}

/**
 * Drop a broken newest candle: some feeds publish today's bar with a low (or
 * close) of 0 before the session has data, which drags the y-axis to negative
 * prices. A bar is broken if any OHLC value is <= 0, or its low is under half
 * the previous close.
 */
const TF_HINT: Record<string, string> = { "1H": "1 hour per candle", "1D": "1 day per candle", "1W": "1 week per candle", "1M": "1 month per candle" };

function dropBrokenLastCandle<T extends { open?: number; high?: number; low?: number; close?: number }>(rows: T[]): T[] {
    if (!rows || rows.length < 2) return rows;
    const last = rows[rows.length - 1];
    const prev = rows[rows.length - 2];
    const vals = [last.open, last.high, last.low, last.close].filter((v): v is number => typeof v === "number");
    const prevClose = typeof prev.close === "number" ? prev.close : 0;
    const broken = vals.some(v => !(v > 0)) || (prevClose > 0 && typeof last.low === "number" && last.low < prevClose * 0.5);
    return broken ? rows.slice(0, -1) : rows;
}

export default function TradingChart({
    data: rawData,
    title,
    onTimeframeChange,
    currentTimeframe = "1D",
    currencySymbol = "$",
    seamless = false,
    priceLines,
    timeframes = ["1H", "1D", "1W", "1M"],
}: TradingChartProps) {
    const data = useMemo(() => dropBrokenLastCandle(rawData as any[]) as typeof rawData, [rawData]);
    const chartContainerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<any>(null);
    const seriesRef = useRef<any>(null);
    const smaSeriesRef = useRef<any>(null);
    const sma50SeriesRef = useRef<any>(null);
    const sma200SeriesRef = useRef<any>(null);
    const volumeSeriesRef = useRef<any>(null);
    const priceLinesRef = useRef<any[]>([]);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [hoverData, setHoverData] = useState<CandleData | null>(null);
    const ct = useChartTheme();

    // Shared chart palette (lib/chartTheme): the chart sits on its card, so the
    // canvas is transparent and the grid/axis match every other chart.
    const colors = useMemo(() => ({
        text: ct.axis,
        grid: ct.grid,
        borderColor: ct.grid,
        crosshair: ct.accent,
    }), [ct]);

    // Initial Chart Setup
    useEffect(() => {
        if (!chartContainerRef.current || typeof window === 'undefined') return;

        const container = chartContainerRef.current;
        const chart = createChart(container, {
            layout: {
                background: { type: ColorType.Solid, color: 'transparent' },
                textColor: colors.text,
                fontSize: 11,
                fontFamily: 'var(--font-geist-sans), system-ui, sans-serif',
            },
            width: container.clientWidth || 650,
            height: container.clientHeight || 450,
            handleScroll: true,
            handleScale: true,
            grid: {
                vertLines: { color: colors.grid, style: 1 },
                horzLines: { color: colors.grid, style: 1 },
            },
            crosshair: {
                mode: CrosshairMode.Normal,
                vertLine: {
                    width: 1,
                    color: colors.crosshair,
                    style: 0,
                    labelBackgroundColor: colors.crosshair,
                },
                horzLine: {
                    width: 1,
                    color: colors.crosshair,
                    style: 0,
                    labelBackgroundColor: colors.crosshair,
                },
            },
            rightPriceScale: {
                visible: true,
                borderColor: colors.borderColor,
                autoScale: true,
                alignLabels: true,
                scaleMargins: {
                    top: 0.15,
                    bottom: 0.15,
                },
            },
            timeScale: {
                borderColor: colors.borderColor,
                timeVisible: true,
                secondsVisible: false,
                barSpacing: 10,
                shiftVisibleRangeOnNewBar: true,
                rightOffset: 5,
                tickMarkFormatter: (time: string | number, tickMarkType: number, locale: string) => {
                    const date = typeof time === 'number' ? new Date(time * 1000) : new Date(time);
                    if (isNaN(date.getTime())) return String(time);
                    if (currentTimeframe === '1H') {
                        if (date.getHours() === 0 || tickMarkType < 1) {
                            return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
                        }
                        return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
                    }
                    return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
                },
            },
            localization: {
                timeFormatter: (time: string | number) => {
                    const date = typeof time === 'number' ? new Date(time * 1000) : new Date(time);
                    if (isNaN(date.getTime())) return String(time);
                    return date.toLocaleString(undefined, { 
                        year: 'numeric', month: 'short', day: 'numeric', 
                        hour: '2-digit', minute: '2-digit' 
                    });
                },
            },
        });

        const series = chart.addSeries(CandlestickSeries, {
            upColor: ct.up, downColor: ct.down,
            borderVisible: false, wickUpColor: ct.up, wickDownColor: ct.down,
            priceLineVisible: true, priceLineWidth: 1, priceLineColor: ct.accent, priceLineStyle: 2,
            priceFormat: {
                type: 'custom',
                formatter: (price: number) => {
                    // Same rule as the rest of the app: whole units from 1,000 up.
                    const abs = Math.abs(price);
                    const d = abs >= 1000 ? 0 : abs < 1 ? 4 : 2;
                    return currencySymbol + price.toLocaleString(undefined, {
                        minimumFractionDigits: d,
                        maximumFractionDigits: abs < 1 ? 6 : d,
                    });
                },
            },
        });

        const volumeSeries = chart.addSeries(HistogramSeries, {
            color: `${ct.accent}26`,
            priceFormat: { type: 'volume' },
            priceScaleId: '',
            lastValueVisible: false,
            priceLineVisible: false,
        });

        volumeSeries.priceScale().applyOptions({
            scaleMargins: { top: 0.8, bottom: 0 },
        });

        // Initialize SMAs
        const smaSeries = chart.addSeries(LineSeries, { color: ct.ma[0], lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
        const sma50Series = chart.addSeries(LineSeries, { color: ct.ma[1], lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
        const sma200Series = chart.addSeries(LineSeries, { color: ct.ma[2], lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });

        chart.subscribeCrosshairMove((param) => {
            if (param.time && param.point) {
                const candle = param.seriesData.get(series);
                if (candle) setHoverData(candle as any);
            } else {
                setHoverData(null);
            }
        });

        chartRef.current = chart;
        seriesRef.current = series;
        volumeSeriesRef.current = volumeSeries;
        smaSeriesRef.current = smaSeries;
        sma50SeriesRef.current = sma50Series;
        sma200SeriesRef.current = sma200Series;

        const resizeObserver = new ResizeObserver(entries => {
            if (entries[0] && chartRef.current) {
                const { width, height } = entries[0].contentRect;
                if (width > 0 && height > 0) {
                    chartRef.current.applyOptions({ width, height });
                }
            }
        });

        if (chartContainerRef.current) {
            resizeObserver.observe(chartContainerRef.current);
            // Force a resize after a short delay to catch the final layout
            setTimeout(() => {
                if (chartContainerRef.current && chartRef.current) {
                    const { clientWidth, clientHeight } = chartContainerRef.current;
                    chartRef.current.applyOptions({ width: clientWidth, height: clientHeight });
                }
            }, 200);
        }

        return () => {
            resizeObserver.disconnect();
            if (chartRef.current) chartRef.current.remove();
            chartRef.current = null;
            seriesRef.current = null;
            volumeSeriesRef.current = null;
            smaSeriesRef.current = null;
            sma50SeriesRef.current = null;
            sma200SeriesRef.current = null;
        };
    }, [isFullscreen, currencySymbol, title, colors]);

    // Scaling and updates
    useEffect(() => {
        if (chartRef.current && seriesRef.current && data && data.length > 0) {
            try {
                seriesRef.current.setData(data);

                if (volumeSeriesRef.current) {
                    const volumeData = data.map(d => ({
                        time: d.time,
                        value: d.volume || 0,
                        color: `${d.close >= d.open ? ct.up : ct.down}4d`
                    }));
                    volumeSeriesRef.current.setData(volumeData);
                }

                // Calculate SMAs
                if (data.length > 20) {
                    const sma20 = [];
                    const sma50 = [];
                    const sma200 = [];
                    for (let i = 0; i < data.length; i++) {
                        if (i >= 19) {
                            const sum = data.slice(i - 19, i + 1).reduce((a, b) => a + b.close, 0);
                            sma20.push({ time: data[i].time, value: sum / 20 });
                        }
                        if (i >= 49) {
                            const sum = data.slice(i - 49, i + 1).reduce((a, b) => a + b.close, 0);
                            sma50.push({ time: data[i].time, value: sum / 50 });
                        }
                        if (i >= 199) {
                            const sum = data.slice(i - 199, i + 1).reduce((a, b) => a + b.close, 0);
                            sma200.push({ time: data[i].time, value: sum / 200 });
                        }
                    }
                    if (smaSeriesRef.current) smaSeriesRef.current.setData(sma20);
                    if (sma50SeriesRef.current) sma50SeriesRef.current.setData(sma50);
                    if (sma200SeriesRef.current) sma200SeriesRef.current.setData(sma200);
                }

                chartRef.current.timeScale().fitContent();
            } catch (err) {
                console.error("Error updating chart data:", err);
            }
        }
    }, [data, colors, isFullscreen]);

    // Support / resistance (and any other) horizontal price lines
    useEffect(() => {
        const series = seriesRef.current;
        if (!series) return;
        priceLinesRef.current.forEach(pl => { try { series.removePriceLine(pl); } catch { /* stale */ } });
        priceLinesRef.current = [];
        (priceLines || []).forEach(l => {
            if (!Number.isFinite(l.price)) return;
            try {
                const pl = series.createPriceLine({
                    price: l.price,
                    color: l.color,
                    lineWidth: 1,
                    lineStyle: 2, // dashed
                    axisLabelVisible: true,
                    title: l.title,
                });
                priceLinesRef.current.push(pl);
            } catch { /* series not ready */ }
        });
    }, [priceLines, data, colors, isFullscreen]);

    useEffect(() => {
        document.body.style.overflow = isFullscreen ? 'hidden' : '';
        
        // Trigger resize after state change
        const timer = setTimeout(() => {
            if (chartContainerRef.current && chartRef.current) {
                const { clientWidth, clientHeight } = chartContainerRef.current;
                chartRef.current.applyOptions({ width: clientWidth, height: clientHeight });
            }
        }, 150);

        return () => { 
            document.body.style.overflow = '';
            clearTimeout(timer);
        };
    }, [isFullscreen]);

    const legend = [
        { show: data.length > 20, label: 'SMA 20', color: ct.ma[0] },
        { show: data.length > 50, label: 'SMA 50', color: ct.ma[1] },
        { show: data.length > 200, label: 'SMA 200', color: ct.ma[2] },
    ].filter(l => l.show);

    const chartContent = (
        <div className={`flex flex-col ${isFullscreen ? '!fixed !inset-0 !z-[10000] bg-white dark:bg-app-dark px-4 pt-safe pb-safe' : (seamless ? 'h-full bg-transparent' : 'card p-4 sm:p-6 h-full')}`}>
            {/* Header */}
            <div className={`flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 shrink-0 ${seamless ? 'mb-3' : 'mb-4'}`}>
                <div className="flex items-center gap-4 min-w-0">
                    <div className="min-w-0">
                        <p className="eyebrow">Price chart · {currentTimeframe}</p>
                        <h3 className="section-title text-fg mt-0.5 truncate">{title}</h3>
                    </div>
                    {hoverData && (
                        <div className="hidden lg:flex items-center gap-4 px-4 py-2 card-inset">
                            {[
                                { k: 'Open', v: hoverData.open },
                                { k: 'High', v: hoverData.high, c: 'text-up' },
                                { k: 'Low', v: hoverData.low, c: 'text-down' },
                                { k: 'Close', v: hoverData.close }
                            ].map(item => (
                                <div key={item.k}>
                                    <p className="eyebrow">{item.k}</p>
                                    <p className={`num text-xs font-semibold ${item.c || 'text-fg'}`}>
                                        {currencySymbol}{item.v?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {onTimeframeChange && timeframes.length > 0 && (
                        <div className="segmented" role="group" aria-label="Timeframe">
                            {timeframes.map(tf => (
                                <button key={tf} type="button" aria-pressed={currentTimeframe === tf} onClick={() => onTimeframeChange(tf)} title={TF_HINT[tf] ?? tf} aria-label={TF_HINT[tf] ?? tf}>
                                    {tf}
                                </button>
                            ))}
                        </div>
                    )}
                    <button type="button" onClick={() => setIsFullscreen(!isFullscreen)} className="btn-icon" aria-label={isFullscreen ? 'Exit full screen' : 'Full screen chart'} title={isFullscreen ? 'Exit full screen' : 'Full screen'}>
                        {isFullscreen ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
                    </button>
                </div>
            </div>

            {/* Chart */}
            <div
                ref={chartContainerRef}
                className={`flex-1 relative overflow-hidden min-h-[220px] sm:min-h-[300px] ${isFullscreen ? 'min-h-0' : 'h-full'}`}
            />

            {/* Legend */}
            {legend.length > 0 && (
                <div className="flex items-center gap-4 flex-wrap shrink-0 mt-3" aria-label="Chart legend">
                    {legend.map(l => (
                        <span key={l.label} className="inline-flex items-center gap-1.5 text-xs text-fg-muted">
                            <span className="w-3 h-0.5 rounded-full" style={{ backgroundColor: l.color }} aria-hidden />
                            {l.label}
                        </span>
                    ))}
                </div>
            )}
        </div>
    );

    if (isFullscreen && typeof document !== 'undefined') {
        return createPortal(chartContent, document.body);
    }

    return chartContent;
}
