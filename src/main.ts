import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { videoStreamMiddleware } from './common/middleware/video-stream.middleware';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true
  }))
 
  app.enableCors({
  origin: [
    'http://localhost:5173',
    'https://najot-eduaction.vercel.app',
  ],
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length'],
  credentials: true,
  });
  app.setGlobalPrefix("api/v1")

  // Streaming endpoint (HTTP 206 Partial Content, chunked 1 MB streaming)
  // Fayllar: http://localhost:3000/files/files/{filename}
  app.use('/files/files', videoStreamMiddleware);

  // Static fayllarni serve qilish (rasm va boshqa fayllar)
  // Rasmlar: http://localhost:3000/files/{filename}
  app.useStaticAssets(join(process.cwd(), 'src', 'uploads'), {
    prefix: '/files',
  });

  const config = new DocumentBuilder()
    .setTitle("CRM N26 group")
    .addBearerAuth()
    .build()  

  const documentFactory = () => SwaggerModule.createDocument(app, config)
  SwaggerModule.setup("swagger", app, documentFactory, {
    swaggerOptions: {
      persistAuthorization: true,
    }
  })

  const server = await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
  // Disable request timeout so large uploads (up to 5 GB) do not abort mid-transfer
  server.requestTimeout = 0;
}
bootstrap();