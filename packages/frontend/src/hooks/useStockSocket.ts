import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getAccessToken } from '../api/client';
import type { PriceUpdateEvent, StockQuote } from '../types';

const WS_URL = import.meta.env.VITE_WS_URL ?? 'http://localhost:4000';

// Maximum number of price points retained per ticker for the session chart.
const MAX_HISTORY_POINTS = 200;

export interface PricePoint {
  time: number;
  price: number;
}

/**
 * Subscribes to real-time price updates for a portfolio over Socket.IO.
 * Returns the latest quotes keyed by ticker, a rolling session price
 * history per ticker (for charting), and a setter to change the
 * portfolio's refresh interval on the server.
 */
export function useStockSocket(portfolioId: string | undefined) {
  const [quotes, setQuotes] = useState<Record<string, StockQuote>>({});
  const [history, setHistory] = useState<Record<string, PricePoint[]>>({});
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!portfolioId) return undefined;

    setQuotes({});
    setHistory({});

    const token = getAccessToken();
    const socket = io(WS_URL, {
      auth: { token },
      transports: ['websocket'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('portfolio:subscribe', { portfolioId });
    });

    socket.on('disconnect', () => setConnected(false));

    socket.on('price:update', (payload: PriceUpdateEvent) => {
      if (payload.portfolioId !== portfolioId) return;
      setQuotes((prev) => {
        const next = { ...prev };
        for (const quote of payload.quotes) {
          next[quote.ticker] = quote;
        }
        return next;
      });
      setHistory((prev) => {
        const next = { ...prev };
        for (const quote of payload.quotes) {
          const existing = next[quote.ticker] ?? [];
          const point: PricePoint = { time: quote.timestamp, price: quote.price };
          next[quote.ticker] = [...existing, point].slice(-MAX_HISTORY_POINTS);
        }
        return next;
      });
    });

    return () => {
      socket.emit('portfolio:unsubscribe', { portfolioId });
      socket.disconnect();
      socketRef.current = null;
    };
  }, [portfolioId]);

  function setRefreshInterval(refreshInterval: number) {
    socketRef.current?.emit('portfolio:setInterval', { portfolioId, refreshInterval });
  }

  return { quotes, history, connected, setRefreshInterval };
}
