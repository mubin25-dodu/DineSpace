import {
  ArgumentsHost,
  BadRequestException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { AllExceptionFilter } from './http-exception.filter';

describe('AllExceptionFilter', () => {
  let filter: AllExceptionFilter;
  let response: {
    status: jest.Mock;
    json: jest.Mock;
  };

  beforeEach(() => {
    filter = new AllExceptionFilter();
    response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns validation errors in the Result response shape', () => {
    filter.catch(
      new BadRequestException(['email must be valid', 'password is required']),
      createHost(response),
    );

    expect(response.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        Success: false,
        Data: null,
        Message: 'email must be valid, password is required',
        statusCode: HttpStatus.BAD_REQUEST,
        path: '/test',
      }),
    );
  });

  it('does not expose unexpected exception details', () => {
    filter.catch(
      new Error('database credentials leaked'),
      createHost(response),
    );

    expect(response.status).toHaveBeenCalledWith(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        Success: false,
        Data: null,
        Message: 'Internal server error',
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      }),
    );
  });
});

function createHost(response: { status: jest.Mock; json: jest.Mock }) {
  return {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({
        method: 'GET',
        url: '/test',
      }),
    }),
  } as unknown as ArgumentsHost;
}
