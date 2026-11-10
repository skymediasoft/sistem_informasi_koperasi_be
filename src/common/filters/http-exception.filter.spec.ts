import { ArgumentsHost, BadRequestException, Logger } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

function run(exception: unknown) {
  const json = vi.fn();
  const res = { status: vi.fn(() => ({ json })) };
  const host = {
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => ({ method: 'GET', url: '/withdrawals/resignations/abc' }),
    }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  return { status: res.status.mock.calls[0][0], body: json.mock.calls[0][0] };
}

describe('HttpExceptionFilter', () => {
  it('masks non-HTTP errors as a generic 500 and logs the real one', () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { status, body } = run(new Error("Incorrect integer value: 'abc'"));

    expect(status).toBe(500);
    expect(body).toMatchObject({ success: false, statusCode: 500, message: 'Internal server error', error: 'Internal Server Error' });
    expect(JSON.stringify(body)).not.toContain('Incorrect integer');
    expect(log.mock.calls[0][1]).toContain('Incorrect integer');
  });

  it('passes HttpException status and messages through', () => {
    const { status, body } = run(new BadRequestException(['NoEmployee should not be empty']));

    expect(status).toBe(400);
    expect(body).toMatchObject({ statusCode: 400, message: ['NoEmployee should not be empty'], error: 'Bad Request' });
  });
});
