import { Type } from 'class-transformer';
import {
  IsDefined,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

function isValidSimulate(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (value === 'ok' || value === 'always_fail') return true;

  const slowMatch = /^slow:(\d+)$/.exec(value);
  if (slowMatch) return Number.isInteger(Number(slowMatch[1])) && Number(slowMatch[1]) >= 0;

  const failThenSucceedMatch = /^fail_then_succeed:(\d+)$/.exec(value);
  if (failThenSucceedMatch) {
    return Number.isInteger(Number(failThenSucceedMatch[1])) && Number(failThenSucceedMatch[1]) >= 0;
  }

  return false;
}

export function IsSimulateValue(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isSimulateValue',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return isValidSimulate(value);
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must be one of: ok, always_fail, slow:<non-negative int>, fail_then_succeed:<non-negative int>`;
        },
      },
    });
  };
}

export class WebhookDataDto {
  @IsString()
  @IsNotEmpty()
  orderId!: string;

  @IsOptional()
  @IsString()
  @IsSimulateValue()
  simulate?: string;

  [key: string]: unknown;
}

export class CreateWebhookDto {
  @IsString()
  @IsNotEmpty()
  eventId!: string;

  @IsString()
  @IsNotEmpty()
  type!: string;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => WebhookDataDto)
  data!: WebhookDataDto;
}
