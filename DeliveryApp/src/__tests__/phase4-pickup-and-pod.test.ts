import * as FileSystem from 'expo-file-system/legacy';
import { confirmDriverPickedUpApi } from '../lib/api';
import {
  getOrderDriverCollectAmount,
  getPickupTaskAvailableActions,
  PickupTaskStatus,
} from '../types/mobile';

describe('Phase 4 Mobile — PickupTask Status Rules, Upload Fallback & POD driverCollectAmount', () => {
  describe('getOrderDriverCollectAmount', () => {
    it('returns backend driver_collect_amount for RECEIVER fee_payer (cod + delivery + insurance)', () => {
      const amount = getOrderDriverCollectAmount({
        cod_amount: 250000,
        driver_collect_amount: 285000,
      });
      expect(amount).toBe(285000);
    });

    it('returns backend driver_collect_amount for RECEIVER fee_payer with cod_amount = 0', () => {
      const amount = getOrderDriverCollectAmount({
        cod_amount: 0,
        driver_collect_amount: 25000,
      });
      expect(amount).toBe(25000);
    });

    it('returns backend driver_collect_amount for SENDER fee_payer (cod only)', () => {
      const amount = getOrderDriverCollectAmount({
        cod_amount: 250000,
        driver_collect_amount: 250000,
      });
      expect(amount).toBe(250000);
    });

    it('returns 0 when SENDER pays fee and cod_amount is 0', () => {
      const amount = getOrderDriverCollectAmount({
        cod_amount: 0,
        driver_collect_amount: 0,
      });
      expect(amount).toBe(0);
    });

    it('safely falls back to cod_amount when driver_collect_amount is null/undefined (never NaN)', () => {
      expect(getOrderDriverCollectAmount({ cod_amount: 120000, driver_collect_amount: null })).toBe(
        120000,
      );
      expect(
        getOrderDriverCollectAmount({ cod_amount: 120000, driver_collect_amount: undefined }),
      ).toBe(120000);
      expect(
        getOrderDriverCollectAmount({ cod_amount: undefined, driver_collect_amount: null }),
      ).toBe(0);
      expect(getOrderDriverCollectAmount(null)).toBe(0);
    });
  });

  describe('getPickupTaskAvailableActions (7 frozen PickupTaskStatus values)', () => {
    it('maps each PickupTaskStatus to its exact allowed Driver actions', () => {
      expect(getPickupTaskAvailableActions('ASSIGNED')).toEqual(['START', 'FAIL']);
      expect(getPickupTaskAvailableActions('PICKING_UP')).toEqual(['PICKED_UP', 'FAIL']);
      expect(getPickupTaskAvailableActions('PICKED_UP')).toEqual(['HANDOVER_HUB']);
      expect(getPickupTaskAvailableActions('HANDOVER_PENDING')).toEqual([]);
      expect(getPickupTaskAvailableActions('COMPLETED')).toEqual([]);
      expect(getPickupTaskAvailableActions('FAILED')).toEqual([]);
      expect(getPickupTaskAvailableActions('CANCELLED')).toEqual([]);
    });

    it('never allows actions once HANDOVER_PENDING or terminal', () => {
      const lockedStates: PickupTaskStatus[] = [
        'HANDOVER_PENDING',
        'COMPLETED',
        'FAILED',
        'CANCELLED',
      ];
      for (const st of lockedStates) {
        expect(getPickupTaskAvailableActions(st)).toHaveLength(0);
      }
    });
  });

  describe('confirmDriverPickedUpApi (multipart photo fallback vs JSON without photo)', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
      jest.restoreAllMocks();
    });

    it('sends JSON POST when no photoUri is provided', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, data: { id: 'task-1', status: 'PICKED_UP' } }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const res = await confirmDriverPickedUpApi('task-1', { note: 'Đã nhận kiện' }, 'jwt-token');

      expect(res.success).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [, init] = fetchMock.mock.calls[0];
      expect(init.method).toBe('POST');
      expect(init.headers['Content-Type']).toBe('application/json');
      expect(JSON.parse(init.body)).toEqual({ note: 'Đã nhận kiện' });
    });

    it('falls back to multipart FormData fetch (NOT JSON) when photoUri is present and native uploadAsync fails', async () => {
      (FileSystem as unknown as { uploadAsync?: jest.Mock }).uploadAsync = jest
        .fn()
        .mockRejectedValue(new Error('Native upload unavailable'));

      const fetchMock = jest
        .fn()
        // First fetch: appendFileToFormData reading local URI (fails gracefully to RN file object)
        .mockRejectedValueOnce(new Error('local uri fetch skipped'))
        // Second fetch: apiFetchMultipart POST with FormData
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ success: true, data: { id: 'task-2', status: 'PICKED_UP' } }),
        });
      global.fetch = fetchMock as unknown as typeof fetch;

      const res = await confirmDriverPickedUpApi(
        'task-2',
        { note: 'Có ảnh', photoUri: 'file:///cache/pickup.jpg' },
        'jwt-token',
      );

      expect(res.success).toBe(true);
      const multipartCall = fetchMock.mock.calls[1];
      expect(multipartCall[0]).toContain('/driver/pickups/task-2/picked-up');
      expect(multipartCall[1].method).toBe('POST');
      expect(multipartCall[1].body).toBeInstanceOf(FormData);
      // Must NOT send JSON Content-Type when uploading photo
      expect(multipartCall[1].headers['Content-Type']).toBeUndefined();
    });
  });
});
