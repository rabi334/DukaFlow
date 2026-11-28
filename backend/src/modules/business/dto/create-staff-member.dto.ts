import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class CreateStaffMemberDto {
  @IsString()
  @IsNotEmpty({ message: 'Full name is required' })
  name: string;

  @IsEmail({}, { message: 'A valid email address is required' })
  email: string;

  @IsString()
  @MinLength(6, { message: 'Initial password must be at least 6 characters long' })
  password: string;

  @IsString()
  @IsNotEmpty({ message: 'Role is required' })
  role: string;
}
