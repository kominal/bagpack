import { Logger } from '@nestjs/common';

// The services log every step; the specs assert on results instead.
Logger.overrideLogger(false);
