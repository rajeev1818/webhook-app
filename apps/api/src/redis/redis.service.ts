import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

// The custom command registered via defineCommand isn't in ioredis's types.
// This is the shape it adds to the client.
type RateLimitCommand = {
  rateLimit(
    key: string,
    capacity: number,
    refillRate: number,
    ttl: number,
  ): Promise<[number, string]>;
};

@Injectable()
export class RedisService implements OnModuleDestroy {
  public client: Redis;

  private lua = `
        local key = KEYS[1]
        local capacity = tonumber(ARGV[1])
        local refill_rate = tonumber(ARGV[2])
        local ttl = tonumber(ARGV[3])

        local redis_time = redis.call('TIME')
        local current_time = tonumber(redis_time[1]) * 1000 + math.floor(tonumber(redis_time[2]) / 1000)
        local data = redis.call('HMGET', key, 'tokens', 'last_updated')
        local tokens = tonumber(data[1])
        local last_updated = tonumber(data[2])

        if tokens == nil then
            tokens = capacity
            last_updated = current_time
        else
            local elapsed = current_time - last_updated
            if elapsed > 0 then
                local refill = (elapsed / 1000) * refill_rate
                tokens = math.min(capacity, tokens + refill)
                last_updated = current_time
            end
        end
        local allowed = 0
        if tokens >= 1 then
            tokens = tokens - 1
            allowed = 1
        end
        redis.call('HSET', key, 'tokens', tokens, 'last_updated', last_updated)
        redis.call('EXPIRE', key, ttl)
        -- tostring so the fractional remainder survives; Redis truncates
        -- Lua numbers to integers when returning them over the protocol.
        return { allowed, tostring(tokens) }
    `;
  constructor() {
    this.client = new Redis({
      host: 'localhost',
      port: 6379,
    });

    this.client.defineCommand('rateLimit', {
      numberOfKeys: 1,
      lua: this.lua,
    });
  }

  rateLimit(
    key: string,
    capacity: number,
    refillRate: number,
    ttl: number,
  ): Promise<[number, string]> {
    return (this.client as Redis & RateLimitCommand).rateLimit(
      key,
      capacity,
      refillRate,
      ttl,
    );
  }

  async onModuleDestroy() {
    await this.client.quit();
  }
}
